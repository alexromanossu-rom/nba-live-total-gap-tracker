import test from "node:test";
import assert from "node:assert/strict";
import { TrackerBot } from "../src/bot.js";

test("starts and stops feed monitoring and shows matching live lines", async () => {
  const eventKey = "Boston Celtics|Dallas Mavericks";
  let liveLines = [];
  const bet365 = {
    lines: () => liveLines,
    ingest() {
      liveLines = [{
        key: eventKey,
        teams: ["Boston Celtics", "Dallas Mavericks"],
        line: 215.5
      }];
    }
  };
  const tracker = { threshold: 7, topicUrl: "https://ntfy.sh/test", update: async () => {} };
  let callbacks;
  let feedStopped = false;
  const bot = new TrackerBot({
    bet365,
    tracker,
    polymarketFactory: (options) => {
      callbacks = options;
      return {
        start() {},
        stop() { feedStopped = true; }
      };
    }
  });

  await bot.ingestBet365("fake Bet365 frame");
  await bot.start();
  await callbacks.onUpdate([{
    key: eventKey,
    teams: ["Boston Celtics", "Dallas Mavericks"],
    line: 222.5
  }]);

  const state = bot.snapshot();
  assert.equal(state.running, true);
  assert.equal(state.games.length, 1);
  assert.deepEqual(state.games[0], {
    key: eventKey,
    teams: ["Boston Celtics", "Dallas Mavericks"],
    bet365: 215.5,
    polymarket: 222.5,
    gap: 7,
    alert: false
  });

  bot.stop();
  assert.equal(bot.snapshot().running, false);
  assert.equal(feedStopped, true);
});
