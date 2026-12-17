import test from "node:test";
import assert from "node:assert/strict";
import { extractPolymarketLines } from "../src/polymarket.js";

test("selects the game total whose live price is closest to even", () => {
  const events = [{
    title: "Boston Celtics vs Dallas Mavericks",
    active: true,
    closed: false,
    markets: [
      {
        groupItemTitle: "Total Points",
        question: "Will the game total be over 215.5 points?",
        outcomes: '["Yes","No"]',
        outcomePrices: '["0.85","0.15"]',
        clobTokenIds: '["token-215","no-215"]'
      },
      {
        groupItemTitle: "Total Points",
        question: "Will the game total be over 222.5 points?",
        outcomes: '["Yes","No"]',
        outcomePrices: '["0.51","0.49"]',
        clobTokenIds: '["token-222","no-222"]'
      }
    ]
  }];

  assert.deepEqual(extractPolymarketLines(events), [{
    key: "Boston Celtics|Dallas Mavericks",
    teams: ["Boston Celtics", "Dallas Mavericks"],
    line: 222.5,
    source: "polymarket"
  }]);
});

test("ignores team/player totals and unrelated games", () => {
  const events = [{
    title: "Boston Celtics vs Dallas Mavericks",
    markets: [{
      groupItemTitle: "Boston Celtics Team Total Points",
      question: "Will Boston score over 110.5?",
      outcomes: '["Yes","No"]',
      clobTokenIds: '["team-yes","team-no"]'
    }]
  }, {
    title: "Toronto Raptors vs Utah Jazz",
    markets: [{
      groupItemTitle: "Total Points",
      question: "Will the game total exceed 210.5?",
      outcomes: '["Yes","No"]',
      clobTokenIds: '["other-yes","other-no"]'
    }]
  }];

  assert.deepEqual(extractPolymarketLines(events), [{
    key: "Toronto Raptors|Utah Jazz",
    teams: ["Toronto Raptors", "Utah Jazz"],
    line: 210.5,
    source: "polymarket"
  }]);
});
