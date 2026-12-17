import { createServer } from "node:http";

const MAX_BODY_BYTES = 1_000_000;

export function startServer({
  feed,
  onBet365Update = async () => {},
  port = Number(process.env.PORT ?? 8485)
}) {
  const server = createServer(async (request, response) => {
    if (request.method === "GET" && request.url === "/health") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end('{"status":"ok"}');
      return;
    }
    if (request.method !== "POST" || request.url !== "/bet365") {
      response.writeHead(404);
      response.end();
      return;
    }
    try {
      const body = await readBody(request);
      const payload = JSON.parse(body);
      const frames = Array.isArray(payload.frames) ? payload.frames : [payload.frame ?? payload.data];
      for (const frame of frames) {
        if (typeof frame === "string") feed.ingest(frame);
      }
      await onBet365Update(feed.lines());
      response.writeHead(204);
      response.end();
    } catch (error) {
      const status = error instanceof SyntaxError ? 400 : error.statusCode ?? 500;
      response.writeHead(status, { "content-type": "text/plain; charset=utf-8" });
      response.end(status === 400 ? "Invalid request body" : "Could not process update");
      if (status === 500) console.error(`Bet365 update failed: ${error.message}`);
    }
  });
  server.listen(port, "127.0.0.1", () => {
    console.log(`Local receiver listening on 127.0.0.1:${server.address().port}`);
  });
  return server;
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    let size = 0;
    request.setEncoding("utf8");
    request.on("data", (chunk) => {
      size += Buffer.byteLength(chunk);
      if (size > MAX_BODY_BYTES) {
        const error = new Error("Request too large");
        error.statusCode = 413;
        reject(error);
        request.destroy();
        return;
      }
      body += chunk;
    });
    request.on("end", () => resolve(body));
    request.on("error", reject);
  });
}
