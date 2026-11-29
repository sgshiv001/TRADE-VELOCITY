import { app, BrowserWindow, Menu, session, shell } from "electron";
import { X509Certificate } from "node:crypto";
import { mkdirSync, readFileSync } from "node:fs";
import { isAbsolute, join } from "node:path";
import { browserSignIn } from "./browser-signin.js";
import { desktopIcon, desktopStatusStyles, desktopWordmark } from "./branding.js";
import { waitForLiveBackend } from "./live-connection.js";
import { createOfflineEngine } from "./offline-engine.js";

const metadata = JSON.parse(readFileSync(join(app.getAppPath(), "package.json"), "utf-8"));
const view = (app.isPackaged ? metadata.tradevelocityDesktopView : process.env.TRADEVELOCITY_DESKTOP_VIEW) === "admin"
  ? "admin" : "trader";
const preview = app.isPackaged && metadata.tradevelocityPreview === true;
const presentation = app.isPackaged && metadata.tradevelocityPresentation === true;
const offline = presentation ? createOfflineEngine() : null;
const title = presentation ? "TradeVelocity" : preview ? "TradeVelocity 2.0 Preview" : view === "admin" ? "TradeVelocity Admin Dashboard" : "TradeVelocity Trader";
app.setName(title);
if (process.platform === "win32" && app.isPackaged && !preview) {
  app.setAppUserModelId(view === "admin" ? "com.tradevelocity.admin"
    : metadata.tradevelocityDesktopView === "trader" ? "com.tradevelocity.trader" : "com.tradevelocity.desktop");
}
const requestedProfile = app.commandLine.getSwitchValue("user-data-dir");
const profile = isAbsolute(requestedProfile) ? requestedProfile : join(app.getPath("appData"), title);
mkdirSync(profile, {recursive: true});
app.setPath("userData", profile);
app.setPath("sessionData", profile);
if (presentation && !app.requestSingleInstanceLock()) app.quit();

const origin = (() => {
  const devUrl = !app.isPackaged ? process.env.TRADEVELOCITY_URL : undefined;
  const url = new URL(preview ? metadata.tradevelocityOrigin : devUrl || "https://gettradevelocity.onrender.com");
  if (url.protocol !== "https:" && (app.isPackaged || url.origin !== "http://127.0.0.1:8000")) {
    throw new Error("Use HTTPS for the hosted workspace");
  }
  if (url.username || url.password) throw new Error("The workspace address cannot contain credentials");
  return url.origin;
})();
const browserLogin = !preview && origin.startsWith("https://");
const workspace = `${origin}/app?desktopView=${view}${browserLogin ? "&desktopBrowser=1" : ""}${presentation ? "&presentation=1" : ""}`;

if (preview && origin === "https://localhost:8443" && /^[0-9A-F:]{95}$/.test(metadata.tradevelocityPreviewFingerprint)) {
  // Desktop staging uses a pinned, short-lived certificate for this loopback origin.
  app.on("certificate-error", (event, _contents, address, _error, certificate, reply) => {
    if (!isWorkspace(address)) return;
    if (new X509Certificate(certificate.data).fingerprint256 === metadata.tradevelocityPreviewFingerprint) {
      event.preventDefault();
      reply(true);
    }
  });
}

function isWorkspace(address: string) {
  try { return new URL(address).origin === origin || Boolean(offline?.matches(address)); } catch { return false; }
}

function openDownload(address: string) {
  try {
    const url = new URL(address);
    if (url.origin === "https://github.com" && url.pathname.startsWith("/sgshiv001/TRADE-VELOCITY/releases")) {
      void shell.openExternal(url.href);
    }
  } catch { /* Deny unsupported URLs. */ }
}

function startupStatus(heading: string, detail: string, loading: boolean, actions = "") {
  const content = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'"><title>TradeVelocity</title>
    <style>${desktopStatusStyles}</style><body><main role="${loading ? "status" : "alert"}">${desktopWordmark}
    <h1>${heading}</h1><p>${detail}</p>${loading ? '<span class="progress" aria-hidden="true"></span>' : ""}${actions}</main></body></html>`;
  return `data:text/html;charset=utf-8,${encodeURIComponent(content)}`;
}

const windowWorkspaces = new WeakMap<BrowserWindow, (mode: "live" | "offline") => Promise<void>>();

function openWindow() {
  const window = new BrowserWindow({
    width: 1440, height: 1000, minWidth: 420, minHeight: 620,
    show: false, backgroundColor: "#101012", icon: desktopIcon, title,
    webPreferences: {sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false},
  });
  window.on("page-title-updated", event => event.preventDefault());
  const signIn = browserLogin ? browserSignIn(window, origin, workspace, view) : null;
  let opening: AbortController | undefined;
  let statusPage: string | undefined;
  const offlineLink = offline ? '<a href="tradevelocity-local:offline">Open Offline demo</a>' : "";
  const liveLink = '<a href="tradevelocity-local:live">Retry live connection</a>';

  async function openWorkspace(mode: "live" | "offline") {
    if (window.isDestroyed() || (mode === "offline" && !offline)) return;
    opening?.abort();
    signIn?.cancel();
    const attempt = new AbortController();
    opening = attempt;
    let timer: NodeJS.Timeout | undefined;

    async function show(heading: string, detail: string, loading: boolean, actions = "") {
      statusPage = startupStatus(heading, detail, loading, actions);
      await window.loadURL(statusPage);
    }

    try {
      if (mode === "offline" && offline) {
        await show("Opening Offline demo", "Starting the bundled matching engine.", true);
        const address = await offline.open();
        attempt.signal.throwIfAborted();
        await window.loadURL(address);
        return;
      }
      if (browserLogin) {
        await show("Connecting to the live workspace",
          "Waiting for the TradeVelocity server. The free host may need about a minute to wake up.", true, offlineLink);
        await waitForLiveBackend(origin, attempt.signal);
      }
      attempt.signal.throwIfAborted();
      await Promise.race([window.loadURL(workspace), new Promise<never>((_, reject) => {
        timer = setTimeout(() => reject(new Error("The live page took too long to load.")), 25_000);
      })]);
    } catch {
      if (attempt.signal.aborted || window.isDestroyed()) return;
      if (mode === "offline") {
        await show("Offline demo could not start", "Retry the demo or connect to the live workspace.", false, liveLink + offlineLink).catch(() => {});
      } else {
        await show("Live connection unavailable", "Check your internet connection or wait for the server, then retry.", false, liveLink + offlineLink).catch(() => {});
      }
    } finally {
      clearTimeout(timer);
      if (opening === attempt) opening = undefined;
    }
  }

  windowWorkspaces.set(window, openWorkspace);
  window.once("closed", () => opening?.abort());
  window.webContents.on("will-navigate", event => {
    const source = window.webContents.getURL();
    if ((source === statusPage || isWorkspace(source)) && ["tradevelocity-local:offline", "tradevelocity-local:live"].includes(event.url)) {
      event.preventDefault();
      void openWorkspace(event.url.endsWith(":offline") ? "offline" : "live");
      return;
    }
    if (signIn?.handle(event.url, window.webContents.getURL())) {
      event.preventDefault();
      return;
    }
    if (!isWorkspace(event.url)) { event.preventDefault(); openDownload(event.url); }
  });
  window.webContents.on("will-redirect", event => {
    if (!isWorkspace(event.url)) event.preventDefault();
  });
  window.webContents.setWindowOpenHandler(({url}) => {
    if (isWorkspace(url)) void window.loadURL(url);
    else openDownload(url);
    return {action: "deny"};
  });
  window.webContents.on("will-attach-webview", event => event.preventDefault());
  window.once("ready-to-show", () => window.show());
  window.webContents.on("did-start-navigation", event => {
    if (event.isMainFrame && isWorkspace(event.url)) signIn?.cancel();
  });
  void openWorkspace(offline && process.argv.includes("--offline-demo") ? "offline" : "live");
}

void app.whenReady().then(() => {
  session.defaultSession.setPermissionRequestHandler((_contents, _permission, done) => done(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  offline?.prepareSession(session.defaultSession);
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    {label: "TradeVelocity", submenu: [{role: "quit"}]},
    {label: "Edit", submenu: [{role: "copy"}, {role: "paste"}, {role: "selectAll"}]},
    {label: "View", submenu: [
      {label: "Live workspace", accelerator: "CmdOrCtrl+R", click: () => {
        const active = BrowserWindow.getFocusedWindow();
        if (active) void windowWorkspaces.get(active)?.("live");
      }},
      ...(offline ? [{label: "Offline demo", accelerator: "CmdOrCtrl+Shift+D", click: () => {
        const active = BrowserWindow.getFocusedWindow();
        if (active) void windowWorkspaces.get(active)?.("offline");
      }}] : []),
      {role: "togglefullscreen"}, {role: "zoomIn"}, {role: "zoomOut"}, {role: "resetZoom"},
    ]},
  ]));
  openWindow();
  app.on("activate", () => { if (BrowserWindow.getAllWindows().length === 0) openWindow(); });
});
app.on("window-all-closed", () => { if (process.platform !== "darwin") app.quit(); });
app.on("before-quit", () => offline?.stop());
app.on("second-instance", () => {
  const window = BrowserWindow.getAllWindows()[0];
  if (!window) return;
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
});
