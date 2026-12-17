import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { startServer } from "../src/server.js";

test("serves dashboard, local state, bot controls, and the Bet365 receiver", async () => {
  const frames = [];
  const controlCalls = [];
  let testNotifications = 0;
  let running = false;
  const bot = {
    ingestBet365: async (frame) => frames.push(frame),
    snapshot: () => ({ running }),
    start: async () => {
      running = true;
      controlCalls.push("start");
      return { running };
    },
    stop: () => {
      running = false;
      controlCalls.push("stop");
      return { running };
    },
    testNotification: async () => {
      testNotifications += 1;
      return { running };
    }
  };
  const server = startServer({
    bot,
    port: 0
  });
  await once(server, "listening");

  try {
    const port = server.address().port;
    const root = await fetch(`http://127.0.0.1:${port}/`);
    assert.equal(root.status, 200);
    assert.match(await root.text(), /Live game totals/);

    const health = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: "ok" });

    const state = await fetch(`http://127.0.0.1:${port}/api/state`);
    assert.deepEqual(await state.json(), { running: false });

    const rejectedControl = await fetch(`http://127.0.0.1:${port}/api/start`, {
      method: "POST",
      headers: { origin: "https://example.com", host: `127.0.0.1:${port}` }
    });
    assert.equal(rejectedControl.status, 403);

    const started = await fetch(`http://127.0.0.1:${port}/api/start`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}"
    });
    assert.deepEqual(await started.json(), { running: true });

    const stopped = await fetch(`http://127.0.0.1:${port}/api/stop`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}"
    });
    assert.deepEqual(await stopped.json(), { running: false });
    assert.deepEqual(controlCalls, ["start", "stop"]);

    const testNotification = await fetch(`http://127.0.0.1:${port}/api/test-notification`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}"
    });
    assert.equal(testNotification.status, 200);
    assert.equal(testNotifications, 1);

    const response = await fetch(`http://127.0.0.1:${port}/bet365`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ frame: "\x14OVInPlay_live\x01F" })
    });
    assert.equal(response.status, 204);
    assert.deepEqual(frames, ["\x14OVInPlay_live\x01F"]);
  } finally {
    server.close();
    await once(server, "close");
  }
});
