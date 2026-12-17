chrome.runtime.onMessage.addListener((message) => {
  if (message?.type !== "bet365-frame" || typeof message.frame !== "string") return;
  fetch("http://127.0.0.1:8485/bet365", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ frame: message.frame })
  }).catch((error) => console.error("Could not reach the local NBA total tracker:", error));
});
