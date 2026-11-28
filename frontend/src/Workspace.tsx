import { useEffect, useRef, useState, type ComponentType } from "react";
import { Activity, ArrowRight, BarChart3, BookOpen, BrainCircuit, Download, History as HistoryIcon, Layers3, Menu, RefreshCw, Search, Server, Star, Timer, Users, X } from "lucide-react";
import { api, download, inr, number, percent, tradeTime } from "./api";
import PriceChart from "./PriceChart";
import { useLiveSession } from "./useLiveSession";
import { ThemeToggle, Watchdog, RealBenchmark, OrderTicket, SessionTools, MarketPrice } from "./Trading";
import type { Analysis, AnomalyReport, History, Lab, Market, Quote, Trade } from "./types";
import type { Trader } from "./AccessGate";
import Tutorial, { fundedTutorialSteps, tutorialSteps } from "./Tutorial";
import AdminActivity, { useTraderActivity } from "./AdminActivity";
import { AnalystPage, EditLists, Inbox, Ledger, PaperAccountStrip, PaperPortfolio, type Profile } from "./AdvancedPanels";
import { desktopView } from "./desktopView";

type Page = "dashboard" | "orders" | "markets" | "watchdog" | "history" | "performance" | "admin"
  | "funded" | "portfolio" | "funds" | "ledger" | "analyst" | "inbox" | "watchlists";
const navigation = [
  { id: "dashboard", label: "Overview", icon: Activity },
  { id: "orders", label: "Orders & depth", icon: BookOpen },
  { id: "markets", label: "Market history", icon: BarChart3 },
  { id: "watchdog", label: "AI watchdog", icon: BrainCircuit },
  { id: "history", label: "Trade history", icon: HistoryIcon },
  { id: "performance", label: "Performance", icon: Timer },
] as const;
const accountNavigation = [
  {id: "funded", label: "Funded terminal", icon: Layers3},
  {id: "portfolio", label: "Portfolio", icon: BarChart3},
  {id: "funds", label: "Virtual funds", icon: Server},
  {id: "ledger", label: "Orders", icon: HistoryIcon},
  {id: "analyst", label: "AI Analyst", icon: BrainCircuit},
  {id: "watchlists", label: "Watchlists", icon: Star},
  {id: "inbox", label: "Notifications", icon: Activity},
] as const;
const errorMessage = (error: unknown) => error instanceof Error ? error.message : "Could not complete the request.";

function Metric({ label, value, note }: { label: string; value: string | number; note: string }) {
  return <div className="metric-card"><span className="metric-head">{label}</span><strong className="metric-value">{value}</strong><small>{note}</small></div>;
}

function OrderBookScene({ lab, symbol }: { lab: Lab; symbol: string }) {
  const asks = lab.book.asks.slice(0, 5).reverse();
  const bids = lab.book.bids.slice(0, 5);
  const levels = [...asks, ...bids];
  const maxQuantity = Math.max(1, ...levels.map(level => level.quantity));
  const bestAsk = lab.book.asks[0];
  const bestBid = lab.book.bids[0];
  const depthLabel = levels.length
    ? `${symbol} order book depth. ${asks.length} sell levels and ${bids.length} buy levels. Best ask ${bestAsk ? inr(bestAsk.price) : "not available"}. Best bid ${bestBid ? inr(bestBid.price) : "not available"}.`
    : `${symbol} order book is empty. Place orders to see real book depth here.`;

  return <div className="depth-scene" role="img" aria-label={depthLabel}>
    <div className="scene-topline"><span><i /> BOOK DEPTH</span><span>{levels.length ? `${levels.length} PRICE LEVELS` : "AWAITING ORDERS"}</span></div>
    <div className={`depth-map ${levels.length ? "has-levels" : "is-empty"}`}>
      <div className="depth-grid-plane" />
      {levels.length ? <div className="depth-columns">
        {asks.map((level, index) => <i aria-hidden="true" key={`ask-${level.price}-${index}`} className="depth-cube ask-cube" style={{ height: `${Math.max(16, level.quantity / maxQuantity * 112)}px` }} />)}
        <div className="depth-match-line" aria-hidden="true"><span /></div>
        {bids.map((level, index) => <i aria-hidden="true" key={`bid-${level.price}-${index}`} className="depth-cube bid-cube" style={{ height: `${Math.max(16, level.quantity / maxQuantity * 112)}px` }} />)}
      </div> : <div className="depth-empty"><Layers3 size={23} /><span>No resting orders yet</span><small>Your orders will shape this view.</small></div>}
      <div className="depth-legend"><span className="ask-label">SELL ORDERS</span><span>PRICE–TIME BOOK</span><span className="bid-label">BUY ORDERS</span></div>
    </div>
    <div className="scene-quotes"><div><span>BEST ASK</span><strong className="ask-label">{bestAsk ? inr(bestAsk.price) : "—"}</strong></div><div className="scene-last"><span>LAST MATCH · {symbol}</span><strong>{lab.stats.last ? inr(lab.stats.last) : "Waiting for first match"}</strong></div><div><span>BEST BID</span><strong className="bid-label">{bestBid ? inr(bestBid.price) : "—"}</strong></div></div>
  </div>;
}

function Dashboard({ lab, symbol, openOrders, shared }: { lab: Lab; symbol: string; openOrders: () => void; shared: boolean }) {
  const latest = lab.trades.at(-1);
  return <>
    <section className="cinematic-stage" aria-labelledby="workspace-heading">
      <div className="stage-copy"><div className="stage-kicker"><i /> {shared ? "SHARED MATCHING ENGINE" : "YOUR LOCAL MATCHING ENGINE"}</div><h1 id="workspace-heading">Workspace overview</h1><p>{shared ? "See the shared order book and your own simulated executions." : "See your orders meet in a clear, animated view of the price–time book."}</p><button className="primary-button" onClick={openOrders}>Place an order <ArrowRight size={16} /></button><div className="stage-caption"><span><Activity size={14} /> Updates as the book changes</span><span>Simulation only</span></div></div>
      <OrderBookScene lab={lab} symbol={symbol} />
    </section>
    <div className="metric-grid four">
      <Metric label="Active orders" value={number(lab.orders.length)} note="Your orders across all symbols" />
      <Metric label="Executed trades" value={number(lab.total_trades)} note="Your executions across all symbols" />
      <Metric label={`${symbol} matched shares`} value={number(lab.stats.volume)} note="From completed executions" />
      <Metric label={`${symbol} VWAP`} value={lab.stats.vwap ? inr(lab.stats.vwap) : "—"} note="Volume-weighted execution price" />
    </div>
    <div className="analytics-grid">
      <section className="panel"><div className="eyebrow">LATEST EXECUTION</div><h2>{latest ? `${latest.symbol} · ${number(latest.quantity)} shares` : "No trades yet"}</h2>
        {latest ? <><strong className="execution-price">{inr(latest.price)}</strong><div className="detail-list"><div><span>Buy order</span><strong>{latest.buy_order_id}</strong></div><div><span>Sell order</span><strong>{latest.sell_order_id}</strong></div><div><span>Time</span><strong>{tradeTime(latest.timestamp)}</strong></div></div></> : <p className="workspace-copy">The engine starts with an empty book. Submit a sell limit order and a compatible buy order in Orders & depth to execute a match. No liquidity is generated automatically.</p>}
      </section>
      <section className="panel"><div className="eyebrow">SESSION STATUS</div><h2>Matching activity</h2><div className="detail-list"><div><span>{shared ? "Shared book commands" : "Recorded commands"}</span><strong>{number(lab.events)}</strong></div><div><span>Traded / active symbols</span><strong>{lab.symbols.length}</strong></div><div><span>Matching priority</span><strong>Price → Arrival time</strong></div><div><span>Execution venue</span><strong>{shared ? "Shared simulation" : "Local simulation"}</strong></div></div></section>
    </div>
  </>;
}

function Orders({ lab, symbol, changed, selectSymbol, shared, funded, followByDefault, accountRevision, Chart }: {
  lab: Lab; symbol: string; changed: () => Promise<void>; selectSymbol: (symbol: string) => void;
  shared: boolean; funded: boolean; followByDefault: boolean; accountRevision: number; Chart?: ComponentType<{symbol: string}>;
}) {
  const [customSymbol, setCustomSymbol] = useState("");
  const [depthNote, setDepthNote] = useState("");
  const [depthBusy, setDepthBusy] = useState(false);
  const [follow, setFollow] = useState(followByDefault);
  const [followError, setFollowError] = useState("");
  const [fetchedQuote, setQuote] = useState<Quote | null>(null);
  const quote = fetchedQuote?.symbol === symbol ? fetchedQuote : null;
  const refreshBook = useRef(changed);
  useEffect(() => { refreshBook.current = changed; }, [changed]);
  useEffect(() => {
    const controller = new AbortController();
    let timer = 0;
    async function refresh() {
      try {
        const next = await api<Quote>(`/quote/${encodeURIComponent(symbol)}`, {signal: controller.signal, timeoutMs: 20_000});
        if (controller.signal.aborted) return;
        setQuote(next);
        setFollowError("");
        if (funded && follow && next.simulation_supported && next.price != null) {
          try {
            const result = await api<{updated: boolean}>(`/paper/liquidity/${encodeURIComponent(symbol)}?follow=true`,
              {method: "POST", signal: controller.signal, timeoutMs: 20_000});
            if (!controller.signal.aborted && result.updated) await refreshBook.current();
          } catch (cause) {
            if (!controller.signal.aborted) setFollowError(errorMessage(cause));
          }
        }
      } catch {
        if (!controller.signal.aborted) setQuote({symbol, price: null, kind: "unavailable", source: null, as_of: null});
      } finally {
        if (!controller.signal.aborted) timer = window.setTimeout(refresh, 60_000);
      }
    }
    void refresh();
    return () => { controller.abort(); window.clearTimeout(timer); };
  }, [symbol, funded, follow]);
  const max = Math.max(1, ...[...lab.book.bids, ...lab.book.asks].map(level => level.quantity));
  const bid = lab.book.bids[0], ask = lab.book.asks[0];
  async function loadDepth() {
    setDepthBusy(true);
    try {
      const result = await api<{as_of: string; source: string; updated: boolean}>(`/paper/liquidity/${encodeURIComponent(symbol)}`, {method: "POST"});
      setDepthNote(result.updated ? `Simulated depth loaded from ${result.source} · ${result.as_of}` : "The book already uses a newer market quote.");
      if (result.updated) await changed();
    } catch (error) { setDepthNote(errorMessage(error)); }
    finally { setDepthBusy(false); }
  }
  return <>
    <div className="section-title"><div><h1>{funded ? "Funded terminal" : "Orders & depth"}</h1><p>{symbol} · {funded ? "Shared paper book with virtual cash and holdings." : shared ? "Trade practice shares with other signed-in traders." : "Place and manage orders in your local book."}</p></div><MarketPrice quote={quote} /></div>
    <form className="custom-symbol-form" onSubmit={event => { event.preventDefault(); selectSymbol(customSymbol.toUpperCase()); setCustomSymbol(""); }}><label>NSE or custom symbol<input aria-label="Custom engine symbol" required maxLength={16} pattern={String.raw`[A-Za-z][A-Za-z0-9.&\-]*`} placeholder="For example, SBIN" value={customSymbol} onChange={event => setCustomSymbol(event.target.value)} /></label><button className="secondary-button" type="submit">Use symbol</button><span className="fine-print">Provider prices are shown when available. You can also use a practice symbol.</span></form>
    {funded && <>
      <PaperAccountStrip symbol={symbol} revision={accountRevision} />
      <div className="v1-inline">
        <button className="secondary-button" disabled={depthBusy || !quote?.simulation_supported || quote.price == null} onClick={() => void loadDepth()}>Load simulated depth</button>
        <label><input type="checkbox" checked={follow} onChange={event => setFollow(event.target.checked)} /> Follow market prices</label>
        <span className="fine-print">{quote?.price != null && !quote.simulation_supported
          ? "Automatic depth is available for supported NSE symbols."
          : "While open, the terminal checks for provider updates about once a minute."}</span>
        {(depthNote || followError) && <p role="status">{followError || depthNote}</p>}
      </div>
    </>}
    {funded && Chart && <Chart symbol={symbol} />}
    <OrderTicket key={symbol} symbol={symbol} lab={lab} changed={changed} quote={quote} shared={shared} funded={funded} />
    <div className="metric-grid four"><Metric label="Best bid" value={bid ? inr(bid.price) : "—"} note="Highest resting buy price" /><Metric label="Best ask" value={ask ? inr(ask.price) : "—"} note="Lowest resting sell price" /><Metric label="Spread" value={bid && ask ? inr(Number(ask.price) - Number(bid.price)) : "—"} note="Requires both sides of the book" /><Metric label="Resting shares" value={number([...lab.book.bids, ...lab.book.asks].reduce((sum, level) => sum + level.quantity, 0))} note="Top 30 levels on each side" /></div>
    <section className="panel"><div className="panel-heading"><div><div className="eyebrow">{symbol} / ORDER BOOK</div><h2>Market depth</h2></div><span className="status"><i /> {shared ? "SHARED BOOK" : "LOCAL ENGINE"}</span></div>
      <div className="depth-sides">{(["bids", "asks"] as const).map(side => <div key={side}><h3 className={side === "bids" ? "success-text" : "danger-text"}>{side === "bids" ? "Buy orders" : "Sell orders"}</h3><div className="depth-header"><span>PRICE</span><span>SHARES</span><span>ORDERS</span></div>{lab.book[side].length ? lab.book[side].map(level => <div className={`depth-row ${side === "bids" ? "bid" : "ask"}`} key={level.price}><span className="depth-bar" style={{ width: `${level.quantity / max * 100}%` }} /><span>{inr(level.price)}</span><span>{number(level.quantity)}</span><span>{level.orders}</span></div>) : <p className="workspace-copy">No resting {side === "bids" ? "buy" : "sell"} orders.</p>}</div>)}</div>
      <p className="fine-print">Orders at the same price follow FIFO. Trades execute at the resting order's price. Unfilled limit quantities remain; unfilled market quantities expire.</p>
    </section>
  </>;
}

function Markets({ market, symbol, refresh, refreshing }: { market: Market | null; symbol: string; refresh: () => void; refreshing: boolean }) {
  const [period, setPeriod] = useState("1Y");
  const [history, setHistory] = useState<History | null>(null);
  const [analysis, setAnalysis] = useState<Analysis | null>(null);
  const [anomaly, setAnomaly] = useState<AnomalyReport | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const [analyzing, setAnalyzing] = useState(false);
  const generation = useRef(0);
  useEffect(() => {
    const current = ++generation.current;
    setHistory(null); setAnalysis(null); setAnomaly(null); setError(""); setLoading(true); setAnalyzing(false);
    api<History>(`/companies/${encodeURIComponent(symbol)}?period=${period}`).then(data => { if (generation.current === current) setHistory(data); }).catch(cause => { if (generation.current === current) setError(errorMessage(cause)); }).finally(() => { if (generation.current === current) setLoading(false); });
    return () => { generation.current++; };
  }, [symbol, period, market]);
  async function analyze() {
    const current = generation.current;
    setAnalyzing(true); setError("");
    try {
      const [insight, report] = await Promise.all([api<Analysis>(`/analysis/${symbol}?period=${period}`), api<AnomalyReport>(`/ai/anomalies/${symbol}?period=${period}`)]);
      if (generation.current === current) { setAnalysis(insight); setAnomaly(report); }
    } catch (cause) { if (generation.current === current) setError(errorMessage(cause)); }
    finally { if (generation.current === current) setAnalyzing(false); }
  }
  const percentage = (value: number | null | undefined) => value == null ? "—" : `${value.toFixed(2)}%`;
  return <>
    <div className="section-title"><div><div className="eyebrow">PROVIDER-DOWNLOADED DAILY BARS</div><h1>Market history · {symbol}</h1><p>Historical prices with source and date shown. This is not a live exchange feed.</p></div><div className="title-actions"><select aria-label="History period" value={period} onChange={event => setPeriod(event.target.value)}>{["1M", "3M", "6M", "1Y", "5Y"].map(value => <option key={value}>{value}</option>)}</select><button className="secondary-button" disabled={refreshing} onClick={refresh}><RefreshCw size={15} className={refreshing ? "spin" : ""} />{refreshing ? "Downloading…" : "Refresh provider data"}</button></div></div>
    {error && <p className="notice error" role="alert">{error}</p>}{loading && <p className="notice" role="status">Loading history…</p>}
    {history && <>
      {history.history.length < 2 && <p className="notice amber" role="status">This period has fewer than two observations. Return and volatility are unavailable; choose a longer period.</p>}
      <div className="metric-grid four"><Metric label="Last daily close" value={history.metrics.last == null ? "—" : inr(history.metrics.last)} note={history.history.at(-1)?.date ?? ""} /><Metric label="Period return" value={history.metrics.growth_pct == null ? "—" : percent(history.metrics.growth_pct)} note="Adjusted-price change" /><Metric label="Annualized volatility" value={percentage(history.metrics.volatility_pct)} note="Daily returns × √252" /><Metric label="Maximum drawdown" value={percentage(history.metrics.drawdown_pct)} note="Selected historical window" /></div>
      <section className="panel"><div className="panel-heading"><div><div className="eyebrow">ADJUSTED DAILY OHLC</div><h2>{market?.companies.find(company => company.symbol === symbol)?.name ?? symbol}</h2></div></div><PriceChart bars={history.history} symbol={symbol} /><p className="fine-print">{history.source}. {history.basis}</p></section>
      <section className="panel"><div className="panel-heading"><div><div className="eyebrow">COMPUTED FROM THE SELECTED WINDOW</div><h2>Historical analysis</h2></div><button className="primary-button" disabled={analyzing} onClick={() => void analyze()}>{analyzing ? "Analyzing…" : "Analyze observations"}</button></div>{analysis ? <><h3>{analysis.headline}</h3><ul className="workspace-copy">{analysis.evidence.map(item => <li key={item}>{item}</li>)}</ul><p className="fine-print">{analysis.method}</p><p>{anomaly?.anomaly_count} of {anomaly?.observations} historical observations flagged as unusual.</p><p className="fine-print">{anomaly?.note} This model fits and scores the same historical window; this is not unseen-data accuracy.</p></> : <p className="workspace-copy">Calculate trend measurements and unusual historical observations. These are not trading instructions or future-price predictions.</p>}</section>
      <section className="panel"><h2>Recent daily bars</h2><div className="table-scroll"><table className="data-table"><thead><tr><th>DATE</th><th>ADJUSTED CLOSE</th><th>RAW CLOSE</th><th>VOLUME</th><th>RSI 14</th></tr></thead><tbody>{history.history.slice(-20).reverse().map(bar => <tr key={bar.date}><td>{bar.date}</td><td>{inr(bar.close)}</td><td>{inr(bar.raw_close)}</td><td>{number(bar.volume)}</td><td>{bar.rsi?.toFixed(2) ?? "—"}</td></tr>)}</tbody></table></div></section>
    </>}
  </>;
}

function TradeHistory({ revision, changed, shared }: { revision: number; changed: () => Promise<void>; shared: boolean }) {
  const [query, setQuery] = useState("");
  const [archive, setArchive] = useState(false);
  const [funded, setFunded] = useState(false);
  const historyPath = shared && funded ? "/paper/trades" : shared && !archive ? "/exchange/trades" : "/lab/trades";
  const [offset, setOffset] = useState(0);
  const [result, setResult] = useState<{ total: number; trades: Trade[] }>({ total: 0, trades: [] });
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  useEffect(() => {
    let active = true; setLoading(true);
    const timer = window.setTimeout(() => {
      api<typeof result>(`${historyPath}?offset=${offset}&limit=50&query=${encodeURIComponent(query)}`).then(data => { if (active) { setResult(data); setError(""); if (offset > 0 && offset >= data.total) setOffset(Math.max(0, Math.floor((data.total - 1) / 50) * 50)); } }).catch(cause => { if (active) setError(errorMessage(cause)); }).finally(() => { if (active) setLoading(false); });
    }, 200);
    return () => { active = false; window.clearTimeout(timer); };
  }, [query, offset, revision, historyPath]);
  async function exportCsv() {
    try {
      const trades = await api<Trade[]>(`${historyPath}/export`);
      const cell = (value: string | number) => `"${String(typeof value === "string" && /^[=+@-]/.test(value) ? `'${value}` : value).replaceAll('"', '""')}"`;
      const rows = trades.map(trade => [trade.trade_id, trade.symbol, Number(trade.price), trade.quantity, trade.buy_order_id, trade.sell_order_id, trade.timestamp ?? "Unknown (legacy record)"].map(cell).join(","));
      download("tradevelocity-all-trades.csv", "trade_id,symbol,price,quantity,buy_order_id,sell_order_id,timestamp\r\n" + rows.join("\r\n"), true); setError("");
    } catch (cause) { setError(errorMessage(cause)); }
  }
  return <>
    <div className="section-title"><div><div className="eyebrow">COMPLETE EXECUTION RECORD</div><h1>Trade history</h1><p>Search every recorded trade, not just the newest 100.</p></div><button className="secondary-button" onClick={() => void exportCsv()}><Download size={15} /> Export all trades</button></div>
    {shared && <div className="title-actions history-source">
      <button className="secondary-button" aria-pressed={funded} onClick={() => {setFunded(true); setArchive(false); setOffset(0);}}>Funded paper trades</button>
      <button className="secondary-button" aria-pressed={!archive && !funded} onClick={() => {setFunded(false); setArchive(false); setOffset(0);}}>Shared book trades</button>
      <button className="secondary-button" aria-pressed={archive} onClick={() => {setFunded(false); setArchive(true); setOffset(0);}}>Private practice archive</button>
    </div>}
    {(!shared || archive) && <SessionTools changed={changed} />}
    <section className="panel"><label className="search-inline"><Search size={16} /><input aria-label="Search trades" value={query} placeholder="Symbol, order ID, or trade ID" onChange={event => { setQuery(event.target.value); setOffset(0); }} /></label>
      {error && <p className="notice error" role="alert">{error}</p>}
      <div className="table-scroll" aria-busy={loading}><table className="data-table"><thead><tr><th>TIME</th><th>SYMBOL</th><th>PRICE</th><th>SHARES</th><th>TRADE ID</th><th>BUY ORDER</th><th>SELL ORDER</th></tr></thead><tbody>{result.trades.map(trade => <tr key={trade.trade_id}><td>{tradeTime(trade.timestamp)}</td><td>{trade.symbol}</td><td>{inr(trade.price)}</td><td>{number(trade.quantity)}</td><td>{trade.trade_id}</td><td>{trade.buy_order_id}</td><td>{trade.sell_order_id}</td></tr>)}</tbody></table></div>
      {!loading && !result.trades.length && <p className="workspace-copy">No matching trades. Completed executions appear here automatically.</p>}
      <div className="history-pagination"><span className="fine-print">{loading ? "Loading…" : `${result.total ? offset + 1 : 0}–${Math.min(offset + 50, result.total)} of ${number(result.total)} trades`}</span><div className="title-actions"><button className="secondary-button" disabled={loading || offset === 0} onClick={() => setOffset(Math.max(0, offset - 50))}>Previous</button><button className="secondary-button" disabled={loading || offset + 50 >= result.total} onClick={() => setOffset(offset + 50)}>Next</button></div></div>
    </section>
  </>;
}

export default function Workspace({trader, Chart}: {trader: Trader | null; Chart?: ComponentType<{symbol: string}>}) {
  const shared = Boolean(trader);
  const traderDesktop = shared && desktopView() === "trader";
  const steps = traderDesktop ? fundedTutorialSteps : tutorialSteps;
  const links = [...navigation.filter(item => !shared || !Chart || item.id !== "watchdog"), ...(shared ? accountNavigation : []), ...(trader?.admin ? [{id: "admin" as const, label: "Admin activity", icon: Users}] : [])];
  useTraderActivity(shared);
  const desktopLaunch = new URLSearchParams(window.location.search).get("desktop") === "1";
  const [page, setPage] = useState<Page>(traderDesktop ? "funded" : "dashboard");
  const [navOpen, setNavOpen] = useState(false);
  const [symbol, setSymbol] = useState("RELIANCE");
  const [lab, setLab] = useState<Lab | null>(null);
  const [market, setMarket] = useState<Market | null>(null);
  const [error, setError] = useState("");
  const [marketError, setMarketError] = useState("");
  const [refreshing, setRefreshing] = useState(false);
  const [revision, setRevision] = useState(0);
  const [accountRevision, setAccountRevision] = useState(0);
  const [profile, setProfile] = useState<Profile | null>(null);
  const [profileError, setProfileError] = useState("");
  const [lastUpdate, setLastUpdate] = useState<string | null>(null);
  const [version, setVersion] = useState("");
  const [tutorialStep, setTutorialStep] = useState<number | null>(
    trader && !trader.tutorial_seen ? 0 : null);
  const [tutorialError, setTutorialError] = useState("");
  const [launchMinimumElapsed, setLaunchMinimumElapsed] = useState(!desktopLaunch);
  const [launchPhase, setLaunchPhase] = useState<"showing" | "leaving" | "hidden">(desktopLaunch ? "showing" : "hidden");
  const [localWatchlist, setLocalWatchlist] = useState<string[]>(() => { try { const value = JSON.parse(localStorage.getItem("tradevelocity-watchlist") ?? "[]"); return Array.isArray(value) ? value.filter((item: unknown) => typeof item === "string" && /^[A-Z][A-Z0-9.&-]{0,15}$/.test(item)).slice(0,30) : []; } catch { return []; } });
  const watchlist = shared ? profile?.watchlists[0]?.symbols ?? [] : localWatchlist;
  const seenRevision = useRef(-1);
  const requestVersion = useRef(0);
  async function loadLab() {
    const current = ++requestVersion.current;
    try { const data = await api<Lab>(`${page === "funded" ? "/paper" : shared ? "/exchange" : "/lab"}?symbol=${encodeURIComponent(symbol)}`); if (current === requestVersion.current) { setLab(data); setError(""); setLastUpdate(new Date().toLocaleTimeString()); if (seenRevision.current !== data.revision) { seenRevision.current = data.revision; setRevision(value => value + 1); } } }
    catch (cause) { if (current === requestVersion.current) setError(errorMessage(cause)); }
  }
  const live = useLiveSession(async () => { await loadLab(); if (shared) setAccountRevision(value => value + 1); });
  const launchReady = lab !== null || Boolean(error);
  useEffect(() => { void loadLab(); return () => { requestVersion.current++; }; }, [symbol, page === "funded"]);
  useEffect(() => { api<Market>("/market").then(setMarket).catch(cause => setMarketError(errorMessage(cause))); }, []);
  useEffect(() => { api<{version: string}>("/health").then(data => setVersion(data.version)).catch(() => {}); }, []);
  useEffect(() => { if (!shared) try { localStorage.setItem("tradevelocity-watchlist", JSON.stringify(localWatchlist)); } catch { /* Local list stays usable. */ } }, [localWatchlist, shared]);
  useEffect(() => {
    if (!shared) return;
    const controller = new AbortController();
    api<Profile>("/account/profile", {signal: controller.signal}).then(data => {
      if (!controller.signal.aborted) setProfile(previous => !previous || data.revision >= previous.revision ? data : previous);
    }).catch(cause => { if (!controller.signal.aborted) setProfileError(errorMessage(cause)); });
    return () => controller.abort();
  }, [shared, accountRevision]);
  async function saveProfile(draft: Profile) {
    const saved = await api<Profile>("/account/profile", {method: "PUT", body: JSON.stringify(draft)});
    setProfile(saved); setProfileError("");
    return saved;
  }
  async function toggleWatch() {
    const list = watchlist.includes(symbol) ? watchlist.filter(item => item !== symbol) : [...watchlist, symbol].slice(-50);
    if (!shared) { setLocalWatchlist(list); return; }
    if (!profile) return;
    try { await saveProfile({...profile, watchlists: [{...profile.watchlists[0], symbols: list}, ...profile.watchlists.slice(1)]}); }
    catch (cause) { setProfileError(errorMessage(cause)); setAccountRevision(value => value + 1); }
  }
  useEffect(() => {
    if (!desktopLaunch) return;
    const timer = window.setTimeout(() => setLaunchMinimumElapsed(true), 720);
    return () => window.clearTimeout(timer);
  }, [desktopLaunch]);
  useEffect(() => {
    if (desktopLaunch && launchMinimumElapsed && launchReady && launchPhase === "showing") setLaunchPhase("leaving");
  }, [desktopLaunch, launchMinimumElapsed, launchReady, launchPhase]);
  useEffect(() => {
    if (launchPhase !== "leaving") return;
    const timer = window.setTimeout(() => setLaunchPhase("hidden"), 520);
    return () => window.clearTimeout(timer);
  }, [launchPhase]);
  async function refreshMarket() {
    setRefreshing(true); setMarketError("");
    try { setMarket(await api<Market>("/market/refresh", { method: "POST" })); }
    catch (cause) { setMarketError(errorMessage(cause)); }
    finally { setRefreshing(false); }
  }
  const symbols = [...new Set(["RELIANCE", "TCS", "INFY", "HDFCBANK", "ICICIBANK", "BHARTIARTL", "LT", "ITC", symbol, ...watchlist, ...(lab?.symbols ?? [])])];
  const selectSymbol = (next: string) => { if (next !== symbol) { setLab(null); setSymbol(next); } };
  const navigate = (next: Page) => { if ((next === "funded") !== (page === "funded")) setLab(null); setPage(next); setNavOpen(false); window.scrollTo({ top: 0 }); };
  function showTutorialStep(step: number) {
    navigate(steps[step].page);
    setTutorialStep(step);
  }
  async function dismissTutorial() {
    setTutorialStep(null);
    if (!trader) return;
    try {
      await api("/auth/tutorial", {method: "POST"});
      setTutorialError("");
    } catch {
      setTutorialError("Your tutorial preference could not be saved. Reopen the tutorial to try again.");
    }
  }
  return <div className="app-shell">
    {tutorialStep !== null && lab && <Tutorial step={tutorialStep} steps={steps} onStep={showTutorialStep}
      onDismiss={() => void dismissTutorial()} />}
    {launchPhase !== "hidden" && <div className={`launch-splash${launchPhase === "leaving" ? " is-leaving" : ""}`} data-testid="desktop-launch-splash" role="status" aria-live="polite" aria-label="TradeVelocity is launching">
      <div className="launch-splash-grid" />
      <div className="launch-splash-glow" />
      <section className="launch-splash-panel" aria-label="TradeVelocity startup">
        <div className="launch-brand"><img src="/icon-192.png" alt="" /><div><strong>TRADE<span>VELOCITY</span></strong><small>LOCAL MATCHING ENGINE</small></div></div>
        <div className="launch-splash-copy"><div className="launch-eyebrow"><i /> WINDOWS WORKSPACE</div><h1>Move at<br /><span>market speed.</span></h1><p>Opening your local order book and preparing your workspace.</p></div>
        <div className="launch-visual" aria-hidden="true"><div className="launch-orbit orbit-one" /><div className="launch-orbit orbit-two" /><div className="launch-floor" /><div className="launch-columns"><i /><i /><i /><i /><i /></div><div className="launch-trace"><span /></div></div>
        <div className="launch-footer"><span className={launchReady && !error ? "ready" : ""}><i />{error ? "CHECKING ENGINE CONNECTION" : launchReady ? "MATCHING ENGINE READY" : "CONNECTING TO LOCAL ENGINE"}</span><small>SIMULATION ONLY · NO BROKER CONNECTION</small></div>
        <div className="launch-progress" aria-hidden="true"><i /></div>
      </section>
    </div>}
    {navOpen && <button className="nav-overlay" aria-label="Close navigation" onClick={() => setNavOpen(false)} />}
    <aside className={`sidebar ${navOpen ? "open" : ""}`}><div className="sidebar-brand"><img className="brand-box" src="/icon-192.png" alt="" width={39} height={39} /><div><strong>TRADE<br />VELOCITY</strong><small>MATCHING WORKSPACE</small></div></div><div className="nav-label">WORKSPACE</div><nav aria-label="Main navigation">{links.map(({ id, label, icon: Icon }) => <button key={id} className={page === id ? "selected" : ""} aria-current={page === id ? "page" : undefined} onClick={() => navigate(id)}><Icon size={17} /><span>{label}</span></button>)}</nav><div className="sidebar-bottom"><div className="engine-status-label">EXECUTION VENUE</div><p className="fine-print">Practice trading</p><div className="engine-version"><Server size={13} /> {shared ? "Shared order book" : "Saved local session"}</div></div></aside>
    <div className="workspace"><header className="topbar"><button className="mobile-menu" aria-label="Open navigation" onClick={() => setNavOpen(true)}><Menu size={20} /></button><div className="crumb"><span>TRADEVELOCITY</span><ArrowRight size={13} /><strong>{links.find(item => item.id === page)?.label}</strong></div><label className="symbol-select"><Layers3 size={16} /><select aria-label="Select symbol" value={symbol} onChange={event => { setLab(null); setSymbol(event.target.value); }}>{symbols.map(value => <option key={value}>{value}</option>)}</select></label><div className="topbar-actions"><ThemeToggle /></div></header>
      <main className="content"><div className="data-strip"><span className={!live.online || error ? "danger-text" : "success-text"} role="status"><Activity size={12} />{!live.online ? "OFFLINE" : error ? "DATA UNAVAILABLE" : live.connected ? "LIVE WORKSPACE UPDATES" : "POLLING · RECONNECTING"}</span><span>LAST SYNC {lastUpdate ?? "—"} · MARKET HISTORY AS OF {market?.as_of ?? "—"}</span></div>
        <div className="watchlist-bar" aria-label="Watchlist"><button className="secondary-button" disabled={shared && !profile} aria-label={`${watchlist.includes(symbol) ? "Remove" : "Add"} ${symbol} ${watchlist.includes(symbol) ? "from" : "to"} watchlist`} onClick={() => void toggleWatch()}><Star size={14} fill={watchlist.includes(symbol) ? "currentColor" : "none"} />{watchlist.includes(symbol) ? "Watching" : "Watch"} {symbol}</button>{watchlist.map(item => <button key={item} className={`watchlist-chip ${item === symbol ? "selected" : ""}`} onClick={() => selectSymbol(item)}>{item}</button>)}</div>
        {error && <div className="notice error" role="alert"><X size={15} />{error}<button className="text-button" onClick={() => void loadLab()}>Retry connection</button></div>}
        {page === "markets" && marketError && <div className="notice error" role="alert">{marketError}</div>}
        <div className="page-transition" key={page} data-page={page}>
          {page === "admin" && trader?.admin ? <AdminActivity />
            : page === "markets" ? <Markets market={market} symbol={symbol} refresh={() => void refreshMarket()} refreshing={refreshing} />
            : page === "performance" ? <RealBenchmark />
            : page === "watchdog" ? <Watchdog symbol={symbol} shared={shared} />
            : page === "portfolio" || page === "funds" ? <PaperPortfolio funds={page === "funds"} revision={accountRevision} />
            : page === "ledger" ? <Ledger hosted={shared} revision={accountRevision} />
            : page === "inbox" ? <Inbox revision={accountRevision} />
            : page === "watchlists" ? profile ? <EditLists profile={profile} save={saveProfile} select={next => { selectSymbol(next); navigate("markets"); }} /> : <p role="status">{profileError || "Loading account watchlists…"}</p>
            : page === "analyst" ? <AnalystPage symbol={symbol} />
            : page === "history" ? <TradeHistory revision={revision + accountRevision} changed={async () => {await loadLab(); setRevision(value => value + 1);}} shared={shared} />
            : lab ? page === "orders" || page === "funded" ? <Orders key={`${page}-${symbol}`} lab={lab} symbol={symbol} changed={async () => { await loadLab(); if (shared) setAccountRevision(value => value + 1); }} selectSymbol={selectSymbol} shared={shared} funded={page === "funded"} followByDefault={traderDesktop} accountRevision={accountRevision} Chart={Chart} />
            : <Dashboard lab={lab} symbol={symbol} shared={shared} openOrders={() => navigate("orders")} />
            : !error && <div className="loading-screen" role="status"><RefreshCw className="spin" size={22} /> Connecting to matching engine…</div>}
        </div>
        {profileError && page !== "watchlists" && <p className="notice error" role="alert">{profileError}</p>}
        {tutorialError && <p className="notice error" role="alert">{tutorialError}</p>}
        <footer><span>TRADEVELOCITY {version && `v${version}`} · WINDOWS & WEB</span>
          <button className="text-button" onClick={() => showTutorialStep(0)}>Open tutorial</button>
          <span>Simulated orders · Historical market data</span>
        </footer>
      </main>
    </div>
  </div>;
}
