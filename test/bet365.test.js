import test from "node:test";
import assert from "node:assert/strict";
import { Bet365Feed } from "../src/bet365.js";

test("reads the current main total for an NBA in-play event", () => {
  const feed = new Bet365Feed();
  feed.ingest(
    "\x14OVInPlay_live\x01F|CL;ID=18;NA=Basketball" +
    "|EV;IT=C18A_1_3;OI=fixture-1;CL=18;CT=NBA;NA=Boston Celtics - Dallas Mavericks" +
    "|MA;FI=fixture-1;ID=total;NA=Total Points" +
    "|PA;FI=fixture-1;NA=Over 215.5;OD=1.91" +
    "|PA;FI=fixture-1;NA=Under 215.5;OD=1.91|\x08"
  );
  assert.deepEqual(feed.lines(), [{
    key: "Boston Celtics|Dallas Mavericks",
    teams: ["Boston Celtics", "Dallas Mavericks"],
    line: 215.5,
    source: "bet365"
  }]);
});

test("updates a market from an incremental Bet365 message", () => {
  const feed = new Bet365Feed();
  feed.ingest(
    "\x14OVInPlay_live\x01F|EV;IT=C18A_1_3;OI=fixture-2;CL=18;NA=Los Angeles Lakers - Miami Heat" +
    "|MA;FI=fixture-2;ID=total;NA=Total Points|PA;FI=fixture-2;NA=Over 211.5;OD=1.9" +
    "|PA;FI=fixture-2;NA=Under 211.5;OD=1.9"
  );
  feed.ingest("\x15OVInPlay_live\x01I|MA;FI=fixture-2;ID=total;NA=Total Points");
  feed.ingest("\x15OVInPlay_live\x01I|PA;FI=fixture-2;NA=Over 216.5;OD=1.9");
  feed.ingest("\x15OVInPlay_live\x01I|PA;FI=fixture-2;NA=Under 216.5;OD=1.9");

  assert.equal(feed.lines()[0]?.line, 216.5);
});

test("does not interpret team or player totals as the game total", () => {
  const feed = new Bet365Feed();
  feed.ingest(
    "\x14OVInPlay_live\x01F|EV;IT=C18A_1_3;OI=fixture-3;CL=18;NA=Boston Celtics - Dallas Mavericks" +
    "|MA;FI=fixture-3;ID=team-total;NA=Team Total Points 110.5" +
    "|PA;FI=fixture-3;NA=Over 110.5;OD=1.9|PA;FI=fixture-3;NA=Under 110.5;OD=1.9"
  );

  assert.deepEqual(feed.lines(), []);
});
