(() => {
  const marker = "__nbaTotalTrackerHook";
  if (window[marker]) return;
  window[marker] = true;

  const NativeWebSocket = window.WebSocket;
  window.WebSocket = new Proxy(NativeWebSocket, {
    construct(target, args, newTarget) {
      const socket = Reflect.construct(target, args, newTarget);
      socket.addEventListener("message", (event) => {
        if (typeof event.data !== "string") return;
        if (!event.data.includes("OVInPlay_") && !/C18/i.test(event.data)) return;
        window.postMessage({ channel: "nba-total-tracker", frame: event.data }, window.location.origin);
      });
      return socket;
    }
  });
})();
