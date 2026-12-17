import { Bet365Feed } from "./bet365.js";
import { TrackerBot } from "./bot.js";
import { startServer } from "./server.js";
import { GapTracker } from "./tracker.js";

const bet365 = new Bet365Feed();
const tracker = new GapTracker();
await tracker.load();
const bot = new TrackerBot({ bet365, tracker });
const server = startServer({ bot });

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.on(signal, () => {
    bot.stop();
    server.close(() => process.exit(0));
  });
}
