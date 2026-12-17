import { createServer } from "node:http";
import { readFile } from "node:fs/promises";

const MAX_BODY_BYTES = 1_000_000;
const STATIC_FILES = new Map([
  ["/", ["index.html", "text/html; charset=utf-8"]],
  ["/styles.css", ["styles.css", "text/css; charset=utf-8"]],
  ["/app.js", ["app.js", "text/javascript; charset=utf-8"]],
  ["/favicon.svg", ["favicon.svg", "image/svg+xml"]]
]);

export function startServer({
  bot,
  port = Number(process.env.PORT ?? 8485)
}) {
  const server = createServer(async (request, response) => {
    const url = new URL(request.url, "http://127.0.0.1");
    if (!isLoopbackHost(request.headers.host, server.address()?.port ?? port)) {
      response.writeHead(403);
      response.end("Local requests only");
      return;
    }
    const staticFile = STATIC_FILES.get(url.pathname);
    if (request.method === "GET" && staticFile) {
      try {
        const content = await readFile(new URL(`../public/${staticFile[0]}`, import.meta.url));
        response.writeHead(200, {
          "content-type": staticFile[1],
          "cache-control": "no-store",
          "x-content-type-options": "nosniff"
        });
        response.end(content);
      } catch {
        response.writeHead(500);
        response.end("Dashboard unavailable");
      }
      return;
    }

    if (request.method === "GET" && request.url === "/health") {
      response.writeHead(200, { "content-type": "application/json" });
      response.end('{"status":"ok"}');
      return;
    }

    if (request.method === "GET" && url.pathname === "/api/state") {
      sendJson(response, 200, bot.snapshot());
      return;
    }

    if (request.method === "POST" && ["/api/start", "/api/stop", "/api/test-notification"].includes(url.pathname)) {
      if (!isLocalOrigin(request)) {
        response.writeHead(403);
        response.end("Local requests only");
        return;
      }
      try {
        const state = url.pathname === "/api/start"
          ? await bot.start()
          : url.pathname === "/api/stop"
            ? bot.stop()
            : await bot.testNotification();
        sendJson(response, 200, state);
      } catch (error) {
        console.error(`Bot control failed: ${error.message}`);
        const message = url.pathname === "/api/test-notification"
          ? error.message
          : "Could not change bot state";
        sendJson(response, 500, { error: message });
      }
      return;
    }

    if (request.method !== "POST" || url.pathname !== "/bet365") {
      response.writeHead(404);
      response.end();
      return;
    }
    try {
      const body = await readBody(request);
      const payload = JSON.parse(body);
      const frames = Array.isArray(payload.frames) ? payload.frames : [payload.frame ?? payload.data];
      for (const frame of frames) {
        if (typeof frame === "string") await bot.ingestBet365(frame);
      }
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

function sendJson(response, status, value) {
  response.writeHead(status, {
    "content-type": "application/json; charset=utf-8",
    "cache-control": "no-store",
    "x-content-type-options": "nosniff"
  });
  response.end(JSON.stringify(value));
}

function isLocalOrigin(request) {
  const origin = request.headers.origin;
  if (!origin) return true;
  try {
    const parsedOrigin = new URL(origin);
    return parsedOrigin.protocol === "http:" && parsedOrigin.host === request.headers.host;
  } catch {
    return false;
  }
}

function isLoopbackHost(host, expectedPort) {
  if (!host) return false;
  const allowedHost = /^(127\.0\.0\.1|localhost):(\d+)$/i.exec(host);
  return Boolean(allowedHost && Number(allowedHost[2]) === Number(expectedPort));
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
