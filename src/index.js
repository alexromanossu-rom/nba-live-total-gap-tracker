import { Bet365Feed } from "./bet365.js";
import { PolymarketFeed } from "./polymarket.js";
import { startServer } from "./server.js";
import { GapTracker } from "./tracker.js";

const bet365 = new Bet365Feed();
const tracker = new GapTracker();
await tracker.load();
let polymarketLines = [];

const compare = () => tracker.update(bet365.lines(), polymarketLines).catch((error) => {
  console.error(`Gap comparison failed: ${error.message}`);
});

const polymarket = new PolymarketFeed({
  onUpdate: (lines) => {
    polymarketLines = lines;
    return compare();
  }
});

startServer({ feed: bet365, onBet365Update: compare });
polymarket.start();

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    polymarket.stop();
    process.exit(0);
  });
}
