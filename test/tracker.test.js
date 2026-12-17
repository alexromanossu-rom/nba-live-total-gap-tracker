import test from "node:test";
import assert from "node:assert/strict";
import { readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { randomUUID } from "node:crypto";
import { GapTracker } from "../src/tracker.js";

test("alerts once above 7 points and rearms at 7 or below", async () => {
  const statePath = join(tmpdir(), `nba-gap-${randomUUID()}.json`);
  const originalFetch = globalThis.fetch;
  const notifications = [];
  globalThis.fetch = async (url, options) => {
    notifications.push({ url, options });
    return { ok: true };
  };
  try {
    const tracker = new GapTracker({ topicUrl: "https://ntfy.sh/test", statePath });
    const bet365 = [line("Boston Celtics|Dallas Mavericks", 215.5)];
    await tracker.update(bet365, [line("Boston Celtics|Dallas Mavericks", 223)]);
    await tracker.update(bet365, [line("Boston Celtics|Dallas Mavericks", 224)]);
    assert.equal(notifications.length, 1);
    assert.match(notifications[0].options.body, /Bet365 215\.5 \| Polymarket 223\.0 \| gap 7\.5 points/);

    await tracker.update(bet365, [line("Boston Celtics|Dallas Mavericks", 222.5)]);
    await tracker.update(bet365, [line("Boston Celtics|Dallas Mavericks", 223)]);
    assert.equal(notifications.length, 2);

    const persisted = JSON.parse(await readFile(statePath, "utf8"));
    assert.deepEqual(persisted.aboveThreshold, ["Boston Celtics|Dallas Mavericks"]);
  } finally {
    globalThis.fetch = originalFetch;
    await rm(statePath, { force: true });
    await rm(`${statePath}.tmp`, { force: true });
  }
});

test("sends a test notification without changing alert state", async () => {
  const statePath = join(tmpdir(), `nba-gap-${randomUUID()}.json`);
  const originalFetch = globalThis.fetch;
  const requests = [];
  globalThis.fetch = async (url, options) => {
    requests.push({ url, options });
    return { ok: true };
  };
  try {
    const tracker = new GapTracker({ topicUrl: "https://ntfy.sh/test", statePath });
    await tracker.testNotification();

    assert.equal(requests.length, 1);
    assert.equal(requests[0].url, "https://ntfy.sh/test");
    assert.equal(requests[0].options.headers.Title, "NBA tracker test");
    assert.match(requests[0].options.body, /Test notification/);
    assert.deepEqual([...tracker.aboveThreshold], []);
  } finally {
    globalThis.fetch = originalFetch;
    await rm(statePath, { force: true });
    await rm(`${statePath}.tmp`, { force: true });
  }
});

function line(key, total) {
  return { key, teams: key.split("|"), line: total };
}
