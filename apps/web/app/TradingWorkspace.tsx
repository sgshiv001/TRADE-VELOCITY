"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import {
  Bell, BookOpen, BrainCircuit, ChartCandlestick, CircleHelp, Compass, History,
  Bitcoin, FlaskConical, LayoutDashboard, LogOut, Menu, MessageCircle, Moon, PanelLeftClose, Search, Settings,
  ShieldCheck, Sparkles, Star, Sun, TrendingUp, UserRound, Wallet, X,
} from "lucide-react";
import type { Trader } from "../../../frontend/src/AccessGate";
import AdminActivity, { useTraderActivity } from "../../../frontend/src/AdminActivity";
import { EditLists, Inbox, Ledger, PaperPortfolio, useResource, type Executions, type Profile, type Wallet as WalletData } from "../../../frontend/src/AdvancedPanels";
import { api } from "../../../frontend/src/api";
import { desktopView } from "../../../frontend/src/desktopView";
import Tutorial, { fundedTutorialSteps } from "../../../frontend/src/Tutorial";
import type { Market } from "../../../frontend/src/types";
import { useLiveSession } from "../../../frontend/src/useLiveSession";
import { ThemeSelect, type Appearance, type Theme } from "./Appearance";
import { Brand } from "./Brand";
import Intelligence from "./Intelligence";
import { ExecutedTrades, Explore, Overview } from "./MarketViews";
import Terminal, { DataState } from "./Terminal";
import PresentationDemo from "./PresentationDemo";
import CryptoMarkets from "./CryptoMarkets";
import TraderProfile from "./TraderProfile";

const groups = [
  {title: "Trading", pages: [
    {id: "overview", label: "Overview", icon: LayoutDashboard}, {id: "trade", label: "Trading terminal", icon: ChartCandlestick},
    {id: "demo", label: "Presentation demo", icon: FlaskConical},
    {id: "markets", label: "Explore markets", icon: Compass}, {id: "watchlist", label: "Watchlists", icon: Star, account: true},
    {id: "crypto", label: "Crypto Markets", icon: Bitcoin},
    {id: "portfolio", label: "Portfolio", icon: Wallet, account: true}, {id: "orders", label: "Orders", icon: BookOpen},
    {id: "trades", label: "Trade history", icon: History}, {id: "funds", label: "Funds", icon: Wallet, account: true},
  ]},
  {title: "Intelligence", pages: [
    {id: "analyst", label: "AI Analyst", icon: BrainCircuit}, {id: "predictions", label: "Predictions", icon: TrendingUp},
    {id: "recommendations", label: "Recommendations", icon: Sparkles}, {id: "assistant", label: "AI Assistant", icon: MessageCircle},
  ]},
  {title: "Account", pages: [
    {id: "profile", label: "Profile", icon: UserRound, account: true},
    {id: "notifications", label: "Notifications", icon: Bell, account: true}, {id: "settings", label: "Settings", icon: Settings},
    {id: "help", label: "Help", icon: CircleHelp},
    {id: "admin", label: "Admin activity", icon: ShieldCheck, account: true, admin: true},
  ]},
] as const;

type Page = typeof groups[number]["pages"][number]["id"];

const menuPages = groups.flatMap(group => [...group.pages] as {id: Page; label: string; icon: typeof Wallet; account?: boolean; admin?: boolean}[]);
const symbolPattern = /^[A-Z][A-Z0-9.&-]{0,15}$/;
const sectionLoading = "Loading account information…";

function route(account: boolean, admin: boolean, offline: boolean) {
  const parameters = new URLSearchParams(location.search);
  const page = menuPages.find(entry => entry.id === parameters.get("view") && visiblePage(entry, account, admin, offline))?.id;
  const symbol = parameters.get("symbol");
  return {page: page ?? (desktopView() === "trader" ? "trade" : "overview"), symbol: symbol && symbolPattern.test(symbol) ? symbol : "RELIANCE",
    marketDetail: page === "markets" && parameters.get("detail") === "stock"} as const;
}

function visiblePage(entry: typeof menuPages[number], account: boolean, admin: boolean, offline: boolean) {
  return (!entry.account || account) && (!entry.admin || admin) &&
    (entry.id !== "demo" || offline) && (entry.id !== "crypto" || !offline);
}

export default function TradingWorkspace({trader, signOut, appearance, setAppearance, theme, offline = false}: {
  trader: Trader | null;
  signOut(): Promise<void>;
  appearance: Appearance;
  setAppearance(value: Appearance): void;
  theme: Theme;
  offline?: boolean;
}) {
  const account = Boolean(trader);
  const admin = trader?.admin === true;
  const [selection, setSelection] = useState(() => route(account, admin, offline));
  const {page, symbol, marketDetail} = selection;
  const [compact, setCompact] = useState(false);
  const [menu, setMenu] = useState(false);
  const [revision, setRevision] = useState(0);
  const [search, setSearch] = useState("");
  const [error, setError] = useState("");
  const [tutorialStep, setTutorialStep] = useState<number | null>(trader && !trader.tutorial_seen ? 0 : null);
  const [savingTutorial, setSavingTutorial] = useState(false);
  const searchDialog = useRef<HTMLDialogElement>(null);
  const market = useResource<Market>("/market");
  const wallet = useResource<WalletData>(account ? "/account/portfolio" : null, revision);
  const profile = useResource<Profile>(account ? "/account/profile" : null, revision);
  const inbox = useResource<Executions>(account ? "/account/notifications" : null, revision);
  const options = market.data?.companies ?? [];
  const selected = options.find(company => company.symbol === symbol);
  const position = wallet.data?.holdings.find(row => row.symbol === symbol);
  const watched = profile.data?.watchlists[0]?.symbols ?? [];
  const refresh = useCallback(async () => { setRevision(value => value + 1); }, []);
  const live = useLiveSession(refresh);
  useTraderActivity(account);

  useEffect(() => {
    function handleHistory() { setSelection(route(account, admin, offline)); }
    window.addEventListener("popstate", handleHistory);
    return () => window.removeEventListener("popstate", handleHistory);
  }, [account, admin, offline]);

  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        if (!searchDialog.current?.open) searchDialog.current?.showModal();
      }
    };
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, []);

  function navigate(next: Page, nextSymbol = symbol, detail = false) {
    const url = new URL(location.href);
    url.pathname = "/app";
    url.searchParams.set("view", next);
    url.searchParams.set("symbol", nextSymbol);
    if (next === "markets" && detail) url.searchParams.set("detail", "stock");
    else url.searchParams.delete("detail");
    if (url.href !== location.href) history.pushState(null, "", url);
    setSelection({page: next, symbol: nextSymbol, marketDetail: next === "markets" && detail});
    searchDialog.current?.close();
    setSearch("");
    setMenu(false);
    window.scrollTo({top: 0});
  }

  async function saveProfile(draft: Profile) {
    const saved = await api<Profile>("/account/profile", {method: "PUT", body: JSON.stringify(draft)});
    await refresh();
    return saved;
  }

  async function toggle(symbol: string) {
    if (!profile.data) return;
    const [first, ...rest] = profile.data.watchlists;
    const symbols = watched.includes(symbol) ? watched.filter(value => value !== symbol) : [...watched, symbol];
    if (symbols.length > 50) { setError("This watchlist already contains 50 instruments."); return; }
    try { await saveProfile({...profile.data, watchlists: [{...first, symbols}, ...rest]}); setError(""); }
    catch (cause) { setError(cause instanceof Error ? cause.message : "Unable to update your watchlist."); await refresh(); }
  }

  async function dismissTutorial() {
    if (savingTutorial) return;
    setSavingTutorial(true);
    try {
      await api("/auth/tutorial", {method: "POST", keepalive: true, timeoutMs: 5000});
    } catch {
      setError("Your tutorial preference could not be saved. You can reopen the guide from Help.");
    } finally {
      setTutorialStep(null);
      setSavingTutorial(false);
    }
  }

  const filtered = options.filter(company =>
    `${company.symbol} ${company.name}`.toLowerCase().includes(search.trim().toLowerCase())).slice(0, 10);
  const typedSymbol = search.trim().toUpperCase();
  const fallbackSymbol = symbolPattern.test(typedSymbol) && !options.some(company => company.symbol === typedSymbol) && !filtered.length;

  return <div className="tv2 tv2-app" data-tv-theme={theme} data-compact={compact}>
    <a className="tv2-skip" href="#workspace-main">Skip to workspace</a>
    {menu && <button className="tv2-scrim" aria-label="Close navigation" onClick={() => setMenu(false)} />}
    <aside className={`tv2-sidebar${menu ? " tv2-sidebar-open" : ""}`}>
      <div className="tv2-sidebar-brand"><Brand /><button className="tv2-icon tv2-collapse" aria-label={compact ? "Expand sidebar" : "Collapse sidebar"}
        onClick={() => setCompact(value => !value)}><PanelLeftClose size={17} /></button></div>
      <nav aria-label="Main navigation">
        {groups.map(group => {
          const pages = menuPages.filter(entry => group.pages.some(item => item.id === entry.id) && visiblePage(entry, account, admin, offline));
          return <div className="tv2-nav-group" key={group.title}><span>{group.title}</span>
            {pages.map(({id, label, icon: Icon}) => <button key={id} title={label} aria-label={label} aria-current={page === id ? "page" : undefined}
              onClick={() => navigate(id)}><Icon size={17} /><span>{label}</span></button>)}
          </div>;
        })}
      </nav>
      <div className="tv2-nav-foot"><i /> <span>{account ? "Paper trading" : "Local practice"}</span></div>
    </aside>
    <div className="tv2-main">
      <header className="tv2-topbar">
        <button className="tv2-icon tv2-open-menu" aria-label="Open navigation" onClick={() => setMenu(true)}><Menu size={22} /></button>
        <button className="tv2-top-search" aria-label="Search stocks and pages" onClick={() => searchDialog.current?.showModal()}>
          <Search size={18} /><span>Search stocks and pages</span><kbd>Ctrl K</kbd>
        </button>
        <div className="tv2-top-right">
          <span className="tv2-connection" role="status"><i data-online={offline || live.online} />{offline ? "Offline demo" : !live.online ? "Offline" : live.connected ? "Connected" : "Syncing"}</span>
          <label className="tv2-symbol-select"><span className="tv2-visually-hidden">Select symbol</span>
            <select value={symbol} onChange={event => navigate(page, event.target.value, marketDetail)}>
              {[symbol, ...options.map(company => company.symbol).filter(value => value !== symbol)].map(value => <option key={value}>{value}</option>)}
            </select></label>
          <button className="tv2-icon tv2-theme-toggle"
            aria-label={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            title={theme === "dark" ? "Switch to light mode" : "Switch to dark mode"}
            onClick={() => setAppearance(theme === "dark" ? "light" : "dark")}>
            {theme === "dark" ? <Sun size={18} /> : <Moon size={18} />}
            <span>{theme === "dark" ? "Light mode" : "Dark mode"}</span>
          </button>
          {account && <button className="tv2-icon" onClick={() => navigate("notifications")}
            aria-label={`Notifications, ${inbox.data?.unread ?? 0} unread`}><Bell size={20} />{!!inbox.data?.unread && <i />}</button>}
          <button className="tv2-icon tv2-avatar" aria-label={account ? "Open profile" : "Account settings"} onClick={() => navigate(account ? "profile" : "settings")}>
            {trader ? (profile.data?.name || trader.username).slice(0, 2).toUpperCase() : <Settings size={19} />}
          </button>
        </div>
      </header>

      <main className="tv2-work" id="workspace-main" tabIndex={-1}>
        {offline ? <p className="tv2-info" role="status">Offline demo · Orders and data stay on this computer. <a href="tradevelocity-local:live">Open live workspace</a></p>
          : !live.online && page !== "trade" && <p className="tv2-info" role="status">Offline. Displayed data may be out of date.</p>}
        {error && <p className="tv2-info" role="alert">{error}</p>}
        <div className="tv2-page" key={page}>
          {page === "overview" && <>
            {wallet.error && <DataState error={wallet.error} retry={wallet.reload} loading="" />}
            <Overview wallet={wallet.data} market={market.data} watched={watched} trade={value => navigate("trade", value)} onMarkets={() => navigate("markets")} />
          </>}
          {marketDetail && <nav className="tv2-market-back" aria-label="Market navigation">
            <button className="tv2-button tv2-outline" onClick={() => navigate("markets")}>← Back to Explore markets</button>
          </nav>}
          {(page === "trade" || marketDetail) && <Terminal key={symbol} symbol={symbol} company={selected} funded={account} revision={revision} theme={theme}
            local={offline} online={offline || live.online} refresh={refresh} cash={wallet.data?.available_cash}
            holdings={wallet.data ? position?.quantity ?? 0 : undefined}
            availableShares={wallet.data ? position ? position.available_quantity : 0 : undefined} />}
          {page === "demo" && offline && <PresentationDemo />}
          {page === "crypto" && !offline && <CryptoMarkets theme={theme} wallet={wallet.data} bookRevision={revision}
            online={live.online} refresh={refresh} />}
          {page === "markets" && <div className="tv2-market-list" hidden={marketDetail}>
            <Explore market={market.data} error={market.error} retry={market.reload} trade={value => navigate("markets", value, true)}
              watched={watched} toggle={profile.data ? value => void toggle(value) : undefined} />
          </div>}
          {page === "watchlist" && (profile.data ? <EditLists profile={profile.data} companies={options} save={saveProfile} select={value => navigate("trade", value)} />
            : <DataState error={profile.error} retry={profile.reload} loading={sectionLoading} />)}
          {(page === "portfolio" || page === "funds") && <PaperPortfolio funds={page === "funds"} revision={revision} />}
          {page === "orders" && <Ledger revision={revision} hosted={account} />}
          {page === "trades" && <ExecutedTrades revision={revision} funded={account} />}
          {(page === "analyst" || page === "predictions" || page === "recommendations" || page === "assistant") &&
            <Intelligence key={symbol + page} symbol={symbol} mode={page} wallet={wallet.data} trade={() => navigate("trade")} />}
          {page === "notifications" && <Inbox revision={revision} />}
          {page === "profile" && trader && (profile.data ? <TraderProfile username={trader.username} profile={profile.data}
            cash={wallet.data?.available_cash} save={saveProfile} openFunds={() => navigate("funds")}
            openSettings={() => navigate("settings")} signOut={signOut} />
            : <DataState error={profile.error} retry={profile.reload} loading={sectionLoading} />)}
          {page === "admin" && admin && <AdminActivity />}
          {page === "settings" && <>
            <div className="tv2-heading"><div><h1>Settings</h1><p>{trader?.username ?? "Local workspace"}</p></div></div>
            <section className="tv2-surface tv2-settings"><h2>Appearance</h2>
              <ThemeSelect appearance={appearance} setAppearance={setAppearance} />
              <label><input type="checkbox" checked={compact} onChange={event => setCompact(event.target.checked)} /> Compact sidebar</label>
            </section>
            <section className="tv2-surface tv2-settings"><h2>Account</h2>
              {account && <button className="tv2-button tv2-outline" onClick={() => void signOut()}><LogOut size={16} /> Sign out</button>}
              <a href="/download">Downloads and release notes</a>
            </section>
          </>}
          {page === "help" && <>
            <div className="tv2-heading"><div><h1>Help</h1><p>Get started with the paper trading workspace.</p></div></div>
            <section className="tv2-surface tv2-settings"><h2>Paper trading guide</h2>
              <p>Choose a stock, review its timestamped quote, and open the trading terminal. A confirmed limit order can fill, partially fill, or rest in the simulated book. Check Orders and Trade History for the result.</p>
              {account && <button className="tv2-button tv2-outline" onClick={() => setTutorialStep(0)}>Open guided tutorial</button>}
              <a href="/#help">Frequently asked questions</a>
            </section>
          </>}
        </div>
        <footer className="tv2-work-footer"><span>TradeVelocity · Paper trading</span><span>{market.data?.as_of ? `Market history through ${market.data.as_of}` : "Market history unavailable"}</span></footer>
      </main>
    </div>
    <dialog className="tv2-search-dialog" ref={searchDialog} aria-labelledby="tv2-search-title">
      <div className="tv2-panel-head"><h2 id="tv2-search-title">Find a stock or page</h2><button className="tv2-icon" onClick={() => searchDialog.current?.close()} aria-label="Close search"><X size={20} /></button></div>
      <input aria-label="Search query" placeholder="Search by symbol, company, or page" value={search} onChange={event => setSearch(event.target.value)} />
      <div className="tv2-search-results">
        {filtered.map(company => <button className="tv2-stock-result" key={company.symbol} onClick={() => navigate("trade", company.symbol)}>
          <strong>{company.symbol}</strong><span>{company.name}</span></button>)}
        {fallbackSymbol && <button className="tv2-stock-result" onClick={() => navigate("trade", typedSymbol)}><strong>{typedSymbol}</strong><span>Open NSE symbol</span></button>}
        {menuPages.filter(item => visiblePage(item, account, admin, offline) && item.label.toLowerCase().includes(search.trim().toLowerCase())).slice(0, 6)
          .map(item => <button key={item.id} onClick={() => navigate(item.id)}><item.icon size={14} /><span>{item.label}</span></button>)}
      </div>
    </dialog>
    {tutorialStep != null && <Tutorial step={tutorialStep} steps={fundedTutorialSteps} saving={savingTutorial}
      onStep={step => { setTutorialStep(step); navigate(step === 2 ? "portfolio" : "trade"); }}
      onDismiss={() => void dismissTutorial()} />}
  </div>;
}
