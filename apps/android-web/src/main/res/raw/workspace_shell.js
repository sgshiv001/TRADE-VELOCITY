(() => {
  if (window !== window.top || window.tradeVelocityAndroid) return;


  function installMobileLayout() {
    const style = document.createElement("style");
    style.textContent = `
      @media (max-width: 600px) {
        .tv2-app .tv2-top-right .tv2-avatar { display: none; }
        .tv2-app .tv2-symbol-select select {
          width: min(40vw, 154px);
          max-width: none;
          font-size: 12px;
          padding-inline: 9px;
        }
      }
    `;
    document.head.append(style);
  }

  if (document.head) installMobileLayout();
  else addEventListener("DOMContentLoaded", installMobileLayout, { once: true });

  const navigationViews = ["markets", "trade", "orders", "portfolio", "profile"];
  const workspace = () => document.querySelector(".tv2-app");
  let pending = false;
  let lastMessage;

  function syncShell() {
    pending = false;
    const app = workspace();
    const accountScreen = document.querySelector("[data-tv-theme]");
    const url = new URL(location.href);
    const message = JSON.stringify({
      workspace: Boolean(app) && url.pathname === "/app",
      view: url.searchParams.get("view") || "overview",
      theme: (app || accountScreen)?.dataset.tvTheme || "",
      modal: Boolean(app?.querySelector(".tv2-scrim, dialog[open], [role='dialog'][aria-modal='true']"))
    });
    if (message !== lastMessage && window.TradeVelocityShell) {
      window.TradeVelocityShell.postMessage(message);
      lastMessage = message;
    }
  }

  function scheduleSync() {
    if (pending) return;
    pending = true;
    requestAnimationFrame(syncShell);
  }

  window.tradeVelocityAndroid = {
    navigate(view) {
      if (!workspace() || location.pathname !== "/app" || !navigationViews.includes(view)) return false;
      const url = new URL(location.href);
      url.searchParams.set("view", view);
      url.searchParams.delete("detail");
      if (url.href !== location.href) {
        history.pushState(null, "", url);
        dispatchEvent(new PopStateEvent("popstate", { state: history.state }));
      }
      scrollTo({ top: 0, behavior: "instant" });
      scheduleSync();
      return true;
    }
  };

  new MutationObserver(scheduleSync).observe(document, {
    subtree: true,
    childList: true,
    attributes: true,
    attributeFilter: ["data-tv-theme", "open"]
  });
  addEventListener("popstate", scheduleSync);
  scheduleSync();
})();
