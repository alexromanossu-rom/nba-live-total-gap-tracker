import { gameKey } from "./teams.js";

const CONTROL = /[\x14\x15]/;
const SPORT_18 = /(?:^|[^A-Z0-9])C18A_[^;|]*/i;

export class Bet365Feed {
  constructor() {
    this.events = new Map();
  }

  ingest(frame) {
    if (typeof frame !== "string" || !CONTROL.test(frame)) return;
    for (const chunk of frame.split("|\x08")) {
      const marker = chunk.search(CONTROL);
      if (marker < 0) continue;
      const mode = chunk[marker];
      const [topic, payload = ""] = chunk.slice(marker + 1).split("\x01", 2);
      if (/^OVInPlay_/i.test(topic)) {
        if (mode === "\x14") this.events.clear();
        this.#parsePayload(payload, mode === "\x14");
      } else if (SPORT_18.test(topic) || /C18/i.test(topic)) {
        this.#parsePayload(payload, false, topic);
      }
    }
  }

  lines() {
    return [...this.events.values()]
      .map((event) => {
        const key = gameKey(event.name);
        const total = findMainTotal(event.markets);
        return key && total !== null
          ? { key, teams: key.split("|"), line: total, source: "bet365" }
          : null;
      })
      .filter(Boolean);
  }

  #parsePayload(payload, snapshot, topic = "") {
    const parts = payload.split("|").filter(Boolean);
    const action = parts[0];
    if (!snapshot && action === "U") {
      const update = parseFields(parts.slice(1).join("|"));
      const id = update.OI ?? update.FI ?? topic.split("/").at(-1);
      const event = this.events.get(id);
      if (event) Object.assign(event, update);
      return;
    }
    if (!snapshot && action === "D") {
      this.events.delete(topic.split("/").at(-1));
      return;
    }
    const records = snapshot ? parts.slice(1) : action === "I" ? parts.slice(1) : parts;
    let currentEvent = null;
    for (const record of records) {
      const action = record.slice(0, 2);
      const fields = parseFields(record.slice(3));
      if (action === "EV") {
        const it = fields.IT ?? "";
        if (it && !/C18A_/i.test(it) && fields.CL !== "18" && fields.ID !== "18") {
          currentEvent = null;
          continue;
        }
        const id = fields.OI ?? fields.C3 ?? fields.ID ?? topic;
        if (!id) continue;
        currentEvent = id;
        const existing = this.events.get(id) ?? { id, markets: [] };
        Object.assign(existing, fields);
        existing.name = fields.NA ?? existing.name ?? "";
        existing.markets ??= [];
        this.events.set(id, existing);
      } else if (action === "MA") {
        const event = this.#eventFor(fields.FI, currentEvent);
        if (!event) continue;
        const market = {
          id: fields.ID ?? fields.MA ?? `${event.id}:${event.markets.length}`,
          name: fields.NA ?? "",
          odds: []
        };
        const existingIndex = event.markets.findIndex((entry) => entry.id === market.id);
        if (existingIndex >= 0) event.markets[existingIndex] = market;
        else event.markets.push(market);
        currentEvent = event.id;
      } else if (action === "PA") {
        const event = this.#eventFor(fields.FI, currentEvent);
        const market = event?.markets.at(-1);
        if (market) market.odds.push(fields);
      } else if (action === "U" && !snapshot) {
        const update = parseFields(record.slice(2));
        const id = update.OI ?? update.FI ?? topic.split("/").at(-1);
        const event = this.events.get(id);
        if (event) Object.assign(event, update);
      }
    }
  }

  #eventFor(fixtureId, fallbackId) {
    return this.events.get(fixtureId) ?? this.events.get(fallbackId) ?? null;
  }
}

function parseFields(text) {
  const result = {};
  for (const item of text.split(";")) {
    const separator = item.indexOf("=");
    if (separator <= 0) continue;
    result[item.slice(0, separator)] = item.slice(separator + 1);
  }
  return result;
}

function parseLine(text) {
  const matches = String(text ?? "").match(/\b([1-9]\d{2}(?:[.,]\d)?)\b/g) ?? [];
  for (const match of matches) {
    const value = Number(match.replace(",", "."));
    if (value >= 100 && value <= 400) return value;
  }
  return null;
}

function decimalOdds(value) {
  const odds = Number(value);
  return Number.isFinite(odds) && odds > 1 ? 1 / odds : null;
}

export function findMainTotal(markets) {
  const candidates = [];
  for (const market of markets ?? []) {
    const name = String(market.name ?? "");
    if (!/\b(total|over\/under)\b/i.test(name)) continue;
    if (/\b(team|player|quarter|half|period)\b/i.test(name)) continue;

    const outcomesByLine = new Map();
    for (const outcome of market.odds ?? []) {
      const label = `${outcome.NA ?? ""} ${outcome.HA ?? ""} ${outcome.HD ?? ""} ${outcome.OR ?? ""}`;
      const line = parseLine(label) ?? parseLine(name);
      if (line === null) continue;
      const direction = /\bover\b/i.test(label) ? "over" : /\bunder\b/i.test(label) ? "under" : null;
      if (!direction) continue;
      const grouped = outcomesByLine.get(line) ?? {};
      grouped[direction] = decimalOdds(outcome.OD);
      outcomesByLine.set(line, grouped);
    }

    for (const [line, prices] of outcomesByLine) {
      const balance = prices.over !== undefined && prices.under !== undefined
        ? Math.abs((prices.over + prices.under) / 2 - 0.5)
        : 0.25;
      candidates.push({ line, balance, marketRank: marketRank(name) });
    }
    if (!outcomesByLine.size) {
      const line = parseLine(name);
      if (line !== null) candidates.push({ line, balance: 0.5, marketRank: marketRank(name) });
    }
  }
  candidates.sort((a, b) => a.marketRank - b.marketRank || a.balance - b.balance);
  return candidates[0]?.line ?? null;
}

function marketRank(name) {
  return /\bgame total\b/i.test(name) ? 0 : /\btotal points\b/i.test(name) ? 1 : 2;
}
