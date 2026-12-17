# NBA Live Total Gap Tracker

Local-first alerts when the live main game-total line on Bet365 differs from the same NBA game's main total on Polymarket by more than 7 points.

## Requirements

- Node.js 22 or newer
- Chrome
- Access to Bet365 live/in-play basketball in a Chrome tab
- The ntfy app subscribed to `https://ntfy.sh/nba-gap-tracker`

The ntfy topic is public: anyone who knows its name can subscribe or publish. Use a private ntfy server/topic instead if that is not acceptable.

## Run

1. Clone the private repo and start the local app (Node.js 22+ required):

   ```sh
   git clone https://github.com/alexromanossu-rom/nba-live-total-gap-tracker.git
   cd nba-live-total-gap-tracker
   npm start
   ```

   Open `http://127.0.0.1:8485` in your browser. The receiver binds only to your own computer. The dashboard starts with comparisons stopped; use **Start tracker** to discover active NBA markets through Polymarket's Gamma API and listen for price changes over Polymarket's market WebSocket. **Stop tracker** disconnects Polymarket and stops notifications; Bet365 lines can still appear from the open browser tab. The `health` endpoint at `http://127.0.0.1:8485/health` reports whether the local app is running.

2. In Chrome, open `chrome://extensions`, enable **Developer mode**, choose **Load unpacked**, and select this repository's `extension` directory.

3. Keep the extension enabled and open Bet365's live/in-play page in that same Chrome profile.
4. On the dashboard, click **Start tracker**. The page must remain open to receive Bet365's live WebSocket updates. Live matchups and the current total from each market appear as the feeds update.

Optional environment settings:

| Variable | Default | Purpose |
| --- | --- | --- |
| `NTFY_TOPIC_URL` | `https://ntfy.sh/nba-gap-tracker` | ntfy publish URL |
| `POLYMARKET_EVENTS_URL` | Gamma events query for NBA series `10345` | Override market discovery if Polymarket changes its series ID or API query |
| `PORT` | `8485` | Local receiver port; update `extension/background.js` if changed |

## Alert behavior

- Only compare an NBA game when both feeds identify the same two teams and a total line.
- Select the game-total market, not team/player/period totals. When multiple total lines are available, use the offered line whose over/under prices are closest to even on Bet365, and the Polymarket threshold priced closest to 50%.
- Notify when the absolute difference is **strictly greater than 7 points**.
- Send one notification on the crossing; re-arm only after the observed gap returns to 7 points or less. State is stored locally in `.tracker-state.json`.
- Use **Test ntfy** in the dashboard to send a sample notification to your configured topic without affecting alert state.
- No scores, odds, recommendations, or bets are emitted by the tracker.

The collector intentionally does not copy code from `joe-bring/bet365-scraper` (which has no declared license). It implements a small, original parser for the Bet365 in-play WebSocket event/market records. Bet365 and Polymarket can change their feed formats; if a line is not uniquely recognized, the tracker skips that comparison rather than guessing.

## Tests

```sh
npm test
```

The tests use representative fixture data and do not require live sportsbook or Polymarket access.
