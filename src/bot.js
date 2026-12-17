import { PolymarketFeed } from "./polymarket.js";

export class TrackerBot {
  constructor({
    bet365,
    tracker,
    onStateChange = () => {},
    polymarketFactory = (options) => new PolymarketFeed(options)
  }) {
    this.bet365 = bet365;
    this.tracker = tracker;
    this.onStateChange = onStateChange;
    this.polymarketFactory = polymarketFactory;
    this.running = false;
    this.startedAt = null;
    this.bet365UpdatedAt = null;
    this.polymarketUpdatedAt = null;
    this.polymarketStatus = "Stopped";
    this.polymarketError = null;
    this.polymarketLines = [];
    this.polymarket = null;
    this.bet365Lines = [];
  }

  async start() {
    if (this.running) return this.snapshot();
    this.polymarketLines = [];
    this.polymarketUpdatedAt = null;
    this.polymarketError = null;
    this.polymarketStatus = "Connecting";
    this.running = true;
    this.startedAt = new Date().toISOString();
    this.polymarket = this.polymarketFactory({
      onUpdate: (lines) => {
        this.polymarketLines = lines;
        this.polymarketUpdatedAt = new Date().toISOString();
        this.#publish();
        return this.#compare();
      },
      onStatus: ({ status, error = null }) => {
        this.polymarketStatus = status;
        this.polymarketError = error;
        this.#publish();
      }
    });
    this.polymarket.start();
    this.#publish();
    return this.snapshot();
  }

  stop() {
    if (!this.running) return this.snapshot();
    this.polymarket?.stop();
    this.polymarket = null;
    this.polymarketLines = [];
    this.polymarketUpdatedAt = null;
    this.running = false;
    this.polymarketStatus = "Stopped";
    this.#publish();
    return this.snapshot();
  }

  async testNotification() {
    await this.tracker.testNotification();
    return this.snapshot();
  }

  async ingestBet365(frame) {
    this.bet365.ingest(frame);
    this.bet365Lines = this.bet365.lines();
    this.bet365UpdatedAt = new Date().toISOString();
    if (this.running) await this.#compare();
    this.#publish();
  }

  snapshot() {
    const polymarketByKey = new Map(this.polymarketLines.map((line) => [line.key, line]));
    const bet365ByKey = new Map(this.bet365Lines.map((line) => [line.key, line]));
    const keys = new Set(bet365ByKey.keys());
    const games = [...keys].map((key) => {
      const bet365 = bet365ByKey.get(key);
      const polymarket = polymarketByKey.get(key);
      return {
        key,
        teams: (bet365 ?? polymarket).teams,
        bet365: bet365?.line ?? null,
        polymarket: polymarket?.line ?? null,
        gap: bet365 && polymarket ? Math.abs(bet365.line - polymarket.line) : null,
        alert: Boolean(bet365 && polymarket && Math.abs(bet365.line - polymarket.line) > this.tracker.threshold)
      };
    }).sort((a, b) => a.teams.join(" vs ").localeCompare(b.teams.join(" vs ")));
    return {
      running: this.running,
      startedAt: this.startedAt,
      threshold: this.tracker.threshold,
      topicUrl: this.tracker.topicUrl,
      updatedAt: latest(this.bet365UpdatedAt, this.polymarketUpdatedAt),
      feeds: {
        bet365: {
          status: fresh(this.bet365UpdatedAt) ? "Receiving updates" : "Waiting for Bet365",
          updatedAt: this.bet365UpdatedAt,
          gameCount: this.bet365Lines.length
        },
        polymarket: {
          status: this.polymarketStatus,
          error: this.polymarketError,
          updatedAt: this.polymarketUpdatedAt,
          gameCount: this.polymarketLines.length
        }
      },
      games
    };
  }

  async #compare() {
    if (!this.running) return;
    await this.tracker.update(this.bet365Lines, this.polymarketLines);
  }

  #publish() {
    this.onStateChange(this.snapshot());
  }
}

function fresh(timestamp) {
  return timestamp && Date.now() - Date.parse(timestamp) < 30_000;
}

function latest(first, second) {
  if (!first) return second;
  if (!second) return first;
  return Date.parse(first) > Date.parse(second) ? first : second;
}
