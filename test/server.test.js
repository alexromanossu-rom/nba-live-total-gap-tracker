import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { startServer } from "../src/server.js";

test("receives Bet365 frames locally and exposes a health check", async () => {
  const frames = [];
  let updates = 0;
  const server = startServer({
    feed: {
      ingest: (frame) => frames.push(frame),
      lines: () => []
    },
    onBet365Update: async () => { updates += 1; },
    port: 0
  });
  await once(server, "listening");

  try {
    const port = server.address().port;
    const health = await fetch(`http://127.0.0.1:${port}/health`);
    assert.equal(health.status, 200);
    assert.deepEqual(await health.json(), { status: "ok" });

    const response = await fetch(`http://127.0.0.1:${port}/bet365`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ frame: "\x14OVInPlay_live\x01F" })
    });
    assert.equal(response.status, 204);
    assert.deepEqual(frames, ["\x14OVInPlay_live\x01F"]);
    assert.equal(updates, 1);
  } finally {
    server.close();
    await once(server, "close");
  }
});
