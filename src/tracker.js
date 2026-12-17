import { readFile, rename, writeFile } from "node:fs/promises";

export class GapTracker {
  constructor({ threshold = 7, topicUrl = process.env.NTFY_TOPIC_URL ?? "https://ntfy.sh/nba-gap-tracker", statePath = ".tracker-state.json" } = {}) {
    this.threshold = threshold;
    this.topicUrl = topicUrl;
    this.statePath = statePath;
    this.aboveThreshold = new Set();
    this.loaded = false;
    this.serializedSave = Promise.resolve();
    this.updateQueue = Promise.resolve();
  }

  async load() {
    if (this.loaded) return;
    this.loaded = true;
    try {
      const state = JSON.parse(await readFile(this.statePath, "utf8"));
      this.aboveThreshold = new Set(state.aboveThreshold ?? []);
    } catch (error) {
      if (error.code !== "ENOENT") throw error;
    }
  }

  update(bet365Lines, polymarketLines) {
    const update = this.updateQueue.then(() => this.#update(bet365Lines, polymarketLines));
    this.updateQueue = update.catch(() => {});
    return update;
  }

  async #update(bet365Lines, polymarketLines) {
    await this.load();
    const polyByKey = new Map(polymarketLines.map((line) => [line.key, line]));
    for (const bet365 of bet365Lines) {
      const polymarket = polyByKey.get(bet365.key);
      if (!polymarket) continue;
      const gap = Math.abs(bet365.line - polymarket.line);
      if (gap > this.threshold) {
        if (!this.aboveThreshold.has(bet365.key)) {
          await this.#notify(bet365, polymarket, gap);
          this.aboveThreshold.add(bet365.key);
          await this.#save();
        }
      } else if (this.aboveThreshold.delete(bet365.key)) {
        await this.#save();
      }
    }
  }

  async #notify(bet365, polymarket, gap) {
    const title = `${bet365.teams.join(" vs ")}: NBA total gap ${gap.toFixed(1)}`;
    const message = `Bet365 ${bet365.line.toFixed(1)} | Polymarket ${polymarket.line.toFixed(1)} | gap ${gap.toFixed(1)} points`;
    await this.#postNotification(title, message);
    console.log(`Alert sent: ${title}`);
  }

  async testNotification() {
    await this.#postNotification(
      "NBA tracker test",
      "Test notification: your NBA live total tracker can reach this ntfy topic."
    );
  }

  async #postNotification(title, message) {
    const response = await fetch(this.topicUrl, {
      method: "POST",
      headers: { Title: title, "Content-Type": "text/plain; charset=utf-8" },
      body: message
    });
    if (!response.ok) throw new Error(`ntfy returned HTTP ${response.status}`);
  }

  #save() {
    const data = JSON.stringify({ aboveThreshold: [...this.aboveThreshold] });
    this.serializedSave = this.serializedSave.then(async () => {
      const temporaryPath = `${this.statePath}.tmp`;
      await writeFile(temporaryPath, data, { mode: 0o600 });
      await rename(temporaryPath, this.statePath);
    });
    return this.serializedSave;
  }
}
