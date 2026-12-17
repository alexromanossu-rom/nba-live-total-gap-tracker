(() => {
  const injectHook = () => {
    if (!document.documentElement) {
      requestAnimationFrame(injectHook);
      return;
    }
    const script = document.createElement("script");
    script.src = chrome.runtime.getURL("hook.js");
    script.onload = () => script.remove();
    document.documentElement.appendChild(script);
  };
  injectHook();

  window.addEventListener("message", (event) => {
    if (event.source !== window || event.origin !== window.location.origin) return;
    if (event.data?.channel !== "nba-total-tracker" || typeof event.data.frame !== "string") return;
    chrome.runtime.sendMessage({ type: "bet365-frame", frame: event.data.frame });
  });
})();
