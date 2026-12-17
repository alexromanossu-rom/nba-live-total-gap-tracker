import { gameKey } from "./teams.js";

const DEFAULT_EVENTS_URL =
  "https://gamma-api.polymarket.com/events?series_id=10345&active=true&closed=false&limit=1000";
const MARKET_WS_URL = "wss://ws-subscriptions-clob.polymarket.com/ws/market";

export function extractPolymarketLines(events, prices = new Map()) {
  const candidates = new Map();
  for (const event of Array.isArray(events) ? events : []) {
    if (event.closed === true || event.active === false) continue;
    const key = gameKey(`${event.title ?? ""} ${event.name ?? ""}`);
    if (!key) continue;
    for (const market of event.markets ?? []) {
      const descriptor = `${market.groupItemTitle ?? ""} ${market.question ?? market.title ?? ""}`;
      if (!isGameTotalMarket(descriptor)) continue;
      const line = parseTotal(descriptor);
      if (line === null) continue;
      const yesTokenId = getYesTokenId(market);
      if (!yesTokenId) continue;
      const fallbackPrice = getYesPrice(market);
      const price = prices.get(yesTokenId) ?? fallbackPrice;
      const list = candidates.get(key) ?? [];
      list.push({
        key,
        teams: key.split("|"),
        line,
        price,
        rank: /game total/i.test(descriptor) ? 0 : /total points/i.test(descriptor) ? 1 : 2
      });
      candidates.set(key, list);
    }
  }
  return [...candidates.values()].map((list) => {
    list.sort((a, b) => a.rank - b.rank || probabilityDistance(a.price) - probabilityDistance(b.price));
    const selected = list[0];
    return { key: selected.key, teams: selected.teams, line: selected.line, source: "polymarket" };
  });
}

export class PolymarketFeed {
  constructor({
    eventsUrl = process.env.POLYMARKET_EVENTS_URL ?? DEFAULT_EVENTS_URL,
    onUpdate,
    onStatus,
    pollMs = 10_000
  }) {
    this.eventsUrl = eventsUrl;
    this.onUpdate = onUpdate;
    this.onStatus = onStatus;
    this.pollMs = pollMs;
    this.events = [];
    this.markets = [];
    this.prices = new Map();
    this.socket = null;
    this.socketTimer = null;
    this.heartbeatTimer = null;
    this.pollTimer = null;
    this.stopped = false;
    this.tokenSignature = "";
  }

  start() {
    this.poll();
    this.pollTimer = setInterval(() => this.poll(), this.pollMs);
  }

  stop() {
    this.stopped = true;
    clearInterval(this.pollTimer);
    clearTimeout(this.socketTimer);
    clearInterval(this.heartbeatTimer);
    this.socket?.close();
  }

  async poll() {
    try {
      const response = await fetch(this.eventsUrl, { headers: { accept: "application/json" } });
      if (!response.ok) throw new Error(`Gamma API returned HTTP ${response.status}`);
      const events = await response.json();
      if (this.stopped) return;
      this.events = Array.isArray(events) ? events : [];
      this.markets = collectMarkets(this.events);
      this.#connectMarketFeed();
      this.onStatus?.({ status: "Connected" });
      this.onUpdate?.(this.lines());
    } catch (error) {
      if (this.stopped) return;
      this.onStatus?.({ status: "Unavailable", error: error.message });
      console.error(`Polymarket discovery failed: ${error.message}`);
    }
  }

  lines() {
    return extractPolymarketLines(this.events, this.prices);
  }

  #connectMarketFeed() {
    const tokens = [...new Set(this.markets.map((market) => market.yesTokenId))].sort();
    const signature = tokens.join(",");
    if (this.stopped || signature === this.tokenSignature) return;
    if (!tokens.length) {
      this.tokenSignature = "";
      this.socket?.close();
      this.socket = null;
      return;
    }
    this.tokenSignature = signature;
    this.socket?.close();
    try {
      const socket = new WebSocket(MARKET_WS_URL);
      let heartbeatTimer;
      this.socket = socket;
      socket.addEventListener("open", () => {
        socket.send(JSON.stringify({
          type: "market",
          assets_ids: tokens,
          custom_feature_enabled: true
        }));
        heartbeatTimer = setInterval(() => {
          if (socket.readyState === WebSocket.OPEN) socket.send("PING");
        }, 10_000);
        this.heartbeatTimer = heartbeatTimer;
        this.onStatus?.({ status: "Live stream connected" });
      });
      socket.addEventListener("message", (event) => {
        if (this.#updatePrices(String(event.data))) this.onUpdate?.(this.lines());
      });
      socket.addEventListener("close", () => {
        clearInterval(heartbeatTimer);
        if (this.heartbeatTimer === heartbeatTimer) this.heartbeatTimer = null;
        if (this.stopped) return;
        if (socket === this.socket) {
          this.onStatus?.({ status: "Reconnecting" });
          this.#scheduleReconnect();
        }
      });
      socket.addEventListener("error", () => socket.close());
    } catch (error) {
      console.error(`Polymarket WebSocket failed: ${error.message}`);
      this.#scheduleReconnect();
    }
  }

  #scheduleReconnect() {
    if (this.stopped || this.socketTimer) return;
    this.socketTimer = setTimeout(() => {
      this.socketTimer = null;
      this.tokenSignature = "";
      this.#connectMarketFeed();
    }, 2_000);
  }

  #updatePrices(raw) {
    let payload;
    try {
      payload = JSON.parse(raw);
    } catch {
      return false;
    }
    const messages = Array.isArray(payload) ? payload : [payload];
    let changed = false;
    for (const message of messages) {
      for (const { tokenId, price } of pricesFromMarketMessage(message)) {
        this.prices.set(tokenId, price);
        changed = true;
      }
    }
    return changed;
  }
}

export function pricesFromMarketMessage(message) {
  if (message.event_type === "book" || (Array.isArray(message.bids) && Array.isArray(message.asks))) {
    const bestBid = Math.max(...message.bids.map((level) => Number(level.price)).filter(Number.isFinite));
    const bestAsk = Math.min(...message.asks.map((level) => Number(level.price)).filter(Number.isFinite));
    const midpoint = Number.isFinite(bestBid) && Number.isFinite(bestAsk) && bestBid > 0 && bestAsk > 0
      ? (bestBid + bestAsk) / 2
      : null;
    return validPrice(message.asset_id, midpoint) ? [{ tokenId: message.asset_id, price: midpoint }] : [];
  }

  const updates = message.price_changes ?? [message];
  return updates.flatMap((update) => {
    const tokenId = update.asset_id ?? update.token_id;
    const bid = Number(update.best_bid);
    const ask = Number(update.best_ask);
    const midpoint = Number.isFinite(bid) && Number.isFinite(ask) && bid > 0 && ask > 0
      ? (bid + ask) / 2
      : null;
    const price = midpoint ?? Number(update.price ?? update.last_trade_price);
    return validPrice(tokenId, price) ? [{ tokenId, price }] : [];
  });
}

function validPrice(tokenId, price) {
  return Boolean(tokenId) && Number.isFinite(price) && price >= 0 && price <= 1;
}

function collectMarkets(events) {
  const markets = [];
  for (const event of events) {
    if (event.closed === true || event.active === false) continue;
    const key = gameKey(`${event.title ?? ""} ${event.name ?? ""}`);
    if (!key) continue;
    for (const market of event.markets ?? []) {
      const descriptor = `${market.groupItemTitle ?? ""} ${market.question ?? market.title ?? ""}`;
      const yesTokenId = getYesTokenId(market);
      if (key && yesTokenId && isGameTotalMarket(descriptor) && parseTotal(descriptor) !== null) {
        markets.push({ key, yesTokenId });
      }
    }
  }
  return markets;
}

function isGameTotalMarket(descriptor) {
  return /\b(total|over\/under)\b/i.test(descriptor)
    && !/\b(team|player|quarter|half|period|first \d+)\b/i.test(descriptor);
}

function parseTotal(text) {
  const matches = String(text).match(/\b([1-9]\d{2}(?:[.,]\d)?)\b/g) ?? [];
  for (const match of matches) {
    const value = Number(match.replace(",", "."));
    if (value >= 100 && value <= 400) return value;
  }
  return null;
}

function getYesTokenId(market) {
  const outcomes = parseArray(market.outcomes);
  const tokenIds = parseArray(market.clobTokenIds ?? market.clob_token_ids);
  if (!tokenIds.length) return null;
  const yesIndex = outcomes.findIndex((outcome) => String(outcome).toLowerCase() === "yes");
  return tokenIds[yesIndex >= 0 ? yesIndex : 0] ?? null;
}

function getYesPrice(market) {
  const outcomes = parseArray(market.outcomes);
  const prices = parseArray(market.outcomePrices ?? market.outcome_prices).map(Number);
  const yesIndex = outcomes.findIndex((outcome) => String(outcome).toLowerCase() === "yes");
  const price = prices[yesIndex >= 0 ? yesIndex : 0];
  return Number.isFinite(price) && price >= 0 && price <= 1 ? price : null;
}

function parseArray(value) {
  if (Array.isArray(value)) return value;
  if (typeof value !== "string") return [];
  try {
    const result = JSON.parse(value);
    return Array.isArray(result) ? result : [];
  } catch {
    return [];
  }
}

function probabilityDistance(price) {
  return Number.isFinite(price) ? Math.abs(price - 0.5) : 0.5;
}
