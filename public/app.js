const elements = {
  botStatus: document.querySelector("#bot-status"),
  botStatusText: document.querySelector("#bot-status-text"),
  controlTitle: document.querySelector("#control-title"),
  controlSubtitle: document.querySelector("#control-subtitle"),
  toggle: document.querySelector("#toggle-bot"),
  toggleLabel: document.querySelector("#toggle-label"),
  bet365Status: document.querySelector("#bet365-feed-status"),
  bet365Detail: document.querySelector("#bet365-feed-detail"),
  polymarketStatus: document.querySelector("#polymarket-feed-status"),
  polymarketDetail: document.querySelector("#polymarket-feed-detail"),
  gameCount: document.querySelector("#game-count"),
  lastUpdated: document.querySelector("#last-updated"),
  gameList: document.querySelector("#game-list"),
  emptyTitle: document.querySelector("#empty-title"),
  emptyDescription: document.querySelector("#empty-description"),
  emptyState: document.querySelector("#empty-state"),
  setupNote: document.querySelector("#setup-note"),
  toast: document.querySelector("#toast")
};

let currentState = null;
let requestPending = false;
let renderedKeys = "";
let toastTimer;

elements.toggle.addEventListener("click", async () => {
  await controlBot(currentState?.running ? "stop" : "start");
});

const testNotificationButton = document.querySelector("#test-notification");
testNotificationButton.addEventListener("click", sendTestNotification);

document.querySelector("#dismiss-setup").addEventListener("click", () => {
  elements.setupNote.hidden = true;
  localStorage.setItem("setupNoteDismissed", "true");
});

if (localStorage.getItem("setupNoteDismissed") === "true") {
  elements.setupNote.hidden = true;
}

async function refreshState() {
  try {
    const response = await fetch("/api/state", { cache: "no-store" });
    if (!response.ok) throw new Error(`Local app returned HTTP ${response.status}`);
    render(await response.json());
    elements.toggle.disabled = false;
  } catch (error) {
    elements.toggle.disabled = true;
    showToast(`Can't reach the local tracker. Is it running? ${error.message}`);
    elements.lastUpdated.textContent = "Local tracker disconnected";
  }
}

async function controlBot(action) {
  if (requestPending) return;
  requestPending = true;
  elements.toggle.disabled = true;
  elements.toggleLabel.textContent = action === "start" ? "Starting…" : "Stopping…";
  try {
    const response = await fetch(`/api/${action}`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}"
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? `Request failed (${response.status})`);
    render(result);
  } catch (error) {
    showToast(`Couldn't ${action} the tracker: ${error.message}`);
  } finally {
    requestPending = false;
    elements.toggle.disabled = false;
    await refreshState();
  }
}

async function sendTestNotification() {
  testNotificationButton.disabled = true;
  testNotificationButton.querySelector("span").textContent = "SENDING";
  try {
    const response = await fetch("/api/test-notification", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: "{}"
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error ?? `Request failed (${response.status})`);
    showToast("Test notification sent. Check your ntfy app.");
  } catch (error) {
    showToast(`Couldn't send the ntfy test: ${error.message}`);
  } finally {
    testNotificationButton.disabled = false;
    testNotificationButton.querySelector("span").textContent = "TEST NTFY";
  }
}

function render(state) {
  currentState = state;
  elements.botStatus.classList.toggle("running", state.running);
  elements.botStatusText.textContent = state.running ? "Running" : "Stopped";
  elements.controlTitle.textContent = state.running ? "Eyes on the live lines" : "Ready when you are";
  elements.controlSubtitle.textContent = state.running
    ? `Monitoring ${state.threshold}-point gaps · Alerts on new crossings`
    : "Start the tracker to watch live lines.";
  elements.toggle.classList.toggle("is-running", state.running);
  elements.toggleLabel.textContent = state.running ? "Stop tracker" : "Start tracker";
  elements.bet365Status.classList.toggle("connected", state.feeds.bet365.gameCount > 0);
  elements.bet365Status.classList.toggle("waiting", state.feeds.bet365.gameCount === 0);
  elements.bet365Status.innerHTML = `<span></span> ${state.feeds.bet365.gameCount > 0 ? "LIVE" : "WAITING"}`;
  elements.bet365Detail.textContent = state.feeds.bet365.gameCount > 0
    ? `${state.feeds.bet365.gameCount} live game${state.feeds.bet365.gameCount === 1 ? "" : "s"} · Chrome feed active`
    : "Waiting for live NBA data from Chrome";

  const poly = state.feeds.polymarket;
  const polyConnected = poly.status === "Live stream connected" || poly.status === "Connected";
  const polyError = poly.status === "Unavailable";
  elements.polymarketStatus.classList.toggle("connected", polyConnected);
  elements.polymarketStatus.classList.toggle("error", polyError);
  elements.polymarketStatus.classList.toggle("waiting", !polyConnected && !polyError);
  elements.polymarketStatus.innerHTML = `<span></span> ${escapeHtml(poly.status.toUpperCase())}`;
  elements.polymarketDetail.textContent = polyError
    ? "API connection unavailable — retrying"
    : `${poly.gameCount} NBA total market${poly.gameCount === 1 ? "" : "s"} found`;

  elements.gameCount.textContent = String(state.games.length);
  elements.lastUpdated.textContent = state.running
    ? state.updatedAt ? `UPDATED · ${formatTime(state.updatedAt)}` : "Waiting for feed data"
    : "Start tracker to monitor lines";
  document.querySelector(".pulse-tiny").classList.toggle("live", state.running);
  renderGames(state);
}

function renderGames(state) {
  const signature = JSON.stringify(state.games);
  if (signature === renderedKeys) return;
  renderedKeys = signature;
  elements.gameList.querySelectorAll(".game-row").forEach((row) => row.remove());
  if (!state.games.length) {
    elements.emptyState.hidden = false;
    elements.emptyTitle.textContent = state.running ? "Waiting for live NBA games" : "Your courtside view is ready";
    elements.emptyDescription.textContent = state.running
      ? "No live NBA total lines yet. Keep Bet365 open in Chrome; live matchups will appear here as soon as both feeds are available."
      : "Start the tracker and keep Bet365 live open in Chrome. Live NBA totals will show up here.";
    return;
  }

  elements.emptyState.hidden = true;
  for (const [index, game] of state.games.entries()) {
    const row = document.createElement("article");
    row.className = `game-row${game.alert ? " alert" : ""}`;
    row.style.animationDelay = `${Math.min(index * 45, 180)}ms`;
    const teamNames = game.teams.map(escapeHtml).join(" <span aria-hidden=\"true\">·</span> ");
    const gapContent = game.gap === null
      ? `<span class="gap-value waiting">—</span>`
      : `<span class="gap-value${game.alert ? " alert" : ""}">${game.gap.toFixed(1)}<small>PTS</small></span>`;
    row.innerHTML = `
      <div class="matchup"><span class="live-tag"><span></span> LIVE</span><span class="teams">${teamNames}</span></div>
      <div class="line-value${game.bet365 === null ? " missing" : ""}"><strong>${formatLine(game.bet365)}</strong><small>GAME TOTAL</small></div>
      <div class="line-value${game.polymarket === null ? " missing" : ""}"><strong>${formatLine(game.polymarket)}</strong><small>MAIN LINE</small></div>
      ${gapContent}`;
    elements.gameList.append(row);
  }
}

function formatLine(line) {
  return line === null ? "—" : Number(line).toFixed(1);
}

function formatTime(timestamp) {
  return new Intl.DateTimeFormat(undefined, { hour: "numeric", minute: "2-digit", second: "2-digit" })
    .format(new Date(timestamp));
}

function latest(first, second) {
  if (!first) return second;
  if (!second) return first;
  return Date.parse(first) > Date.parse(second) ? first : second;
}

function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;"
  })[character]);
}

function showToast(message) {
  elements.toast.textContent = message;
  elements.toast.classList.add("visible");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => elements.toast.classList.remove("visible"), 6000);
}

refreshState();
setInterval(refreshState, 2000);
