import { useEffect, useRef, useState, type FormEvent } from "react";
import { Moon, Sun, Play, RefreshCw, ShieldCheck, Download } from "lucide-react";
import { api, ApiError, download, inr, number } from "./api";
import type { Measurement, Lab, Order, Quote, SharedOrder } from "./types";

const message = (error: unknown) => error instanceof Error ? error.message : "Could not complete the request.";
type OrderResult = { order_id: string; filled: number; remaining: number; resting: boolean };
export const tradeTypeLabels = {intraday: "Intraday", long_term: "Long term"};
type AlertReview = { status: "open" | "reviewed" | "dismissed"; note: string };
type WatchdogReport = { status: string; observations: number; baseline_size: number; flagged: number; open_alerts: number; scored?: number; model_version: string; method: string; calibration: { fit_observations: number; cutoff_observations: number; forest_threshold?: number; robust_threshold?: number; baseline_warning?: string }; alerts: { event: number; order_id: string; price: number; quantity: number; score: number; reasons: string[]; detectors: string[]; review: AlertReview }[]; note: string };

export function ThemeToggle() {
  const [theme, setTheme] = useState(() => { try { return localStorage.getItem("tradevelocity-theme") === "dark" ? "dark" : "light"; } catch { return "light"; } });
  useEffect(() => { document.documentElement.dataset.theme = theme; try { localStorage.setItem("tradevelocity-theme", theme); } catch { /* Theme remains usable for this tab if storage is unavailable. */ } }, [theme]);
  return <button className="theme-toggle" aria-label={`Switch to ${theme === "light" ? "dark" : "light"} mode`} onClick={() => setTheme(theme === "light" ? "dark" : "light")}>{theme === "light" ? <Moon size={16} /> : <Sun size={16} />}<span>{theme === "light" ? "Dark" : "Light"} mode</span></button>;
}

export function MarketPrice({ quote, compact = false, perLot = false, online = true, quoteError = false }: {
  quote: Quote | null; compact?: boolean; perLot?: boolean; online?: boolean; quoteError?: boolean;
}) {
  const timestamp = Date.parse(quote?.as_of ?? "");
  const date = Number.isFinite(timestamp) ? quote?.kind === "close" ? quote.as_of
    : new Date(timestamp).toLocaleString("en-IN", {timeZone: "Asia/Kolkata", dateStyle: "medium", timeStyle: "short"}) + " IST" : "";
  const price = quote?.price;
  const hasPrice = price != null;
  const olderQuote = quote?.kind === "intraday" && Date.now() - timestamp > 5 * 60_000;
  const status = !online ? hasPrice ? "Offline · last available price" : "Offline"
    : quoteError ? hasPrice ? "Refresh failed · last available price" : "Quote unavailable"
    : quote?.kind === "close" ? "Daily close" : olderQuote ? "Older intraday quote"
    : quote?.kind === "intraday" ? "Intraday quote · may be delayed" : hasPrice ? "" : quote ? "Quote unavailable" : "Checking for a quote";
  return <div className={compact ? "ticket-quote" : "order-quote"} aria-label={compact ? "Order market price" : "Market price"}>
    <span>{perLot ? "Reference price per lot" : "Market price"}</span>
    <strong>{hasPrice ? inr(price) : quote || !online || quoteError ? "—" : "Loading…"}</strong>
    {status && <small className="quote-status" data-attention={!online || quoteError || olderQuote}>{status}</small>}
    {date && <small><time dateTime={quote?.as_of ?? undefined}>{date}</time>{quote?.source && ` · ${quote.source}`}</small>}
  </div>;
}

export type OrderSelection = {side: "BUY" | "SELL"; order?: SharedOrder};

const orderStatusLabels: Record<string, string> = {
  open: "Open", partially_filled: "Partially filled", filled: "Filled", cancelled: "Cancelled", expired: "Expired",
};

export function OrderStatus({status}: {status: string}) {
  return <span className="order-status" data-status={status}>{orderStatusLabels[status] ?? "Status unavailable"}</span>;
}

export function OrderTicket({ symbol, lab, changed, quote, shared, funded = false, local = false, availableShares, selection, lotSize, quoteError = false }: {
  symbol: string; lab: Lab; changed: () => Promise<void>; quote: Quote | null; shared: boolean; funded?: boolean; local?: boolean;
  availableShares?: number; selection?: OrderSelection; lotSize?: string; quoteError?: boolean;
}) {
  const [side, setSide] = useState("BUY"), [quantity, setQuantity] = useState(""), [price, setPrice] = useState("");
  const [kind, setKind] = useState("limit"), [busy, setBusy] = useState(false), [notice, setNotice] = useState("");
  const [error, setError] = useState("");
  const [tradeType, setTradeType] = useState<keyof typeof tradeTypeLabels>("long_term");
  const [review, setReview] = useState<Order[] | null>(null);
  const reviewing = review !== null;
  const [editing, setEditing] = useState<Order | null>(null);
  const [editQuantity, setEditQuantity] = useState(""), [editPrice, setEditPrice] = useState("");
  const pending = useRef<{intent: string; body: string; key: string} | null>(null);
  const appliedSelection = useRef<OrderSelection | undefined>(undefined);
  const [target, setTarget] = useState<SharedOrder>();
  const orderPath = funded ? "/paper/orders" : shared ? "/exchange/orders" : "/lab/orders";
  const units = lotSize ? "lots" : "shares";
  const label = lotSize ? "Lots" : "Shares";
  const asset = lotSize ? symbol.slice("CRYPTO-".length) : symbol;
  const describe = (result: OrderResult) => {
    const status = result.resting ? result.filled ? "Partially filled" : "Open"
      : result.remaining ? result.filled ? "Partially filled · remainder closed" : "Unfilled" : "Filled";
    return `${status} · ${result.filled} ${units} filled · ${result.remaining} ${units} ${result.resting ? "open in the book" : "unfilled"}`;
  };
  const orders = lab.orders.filter(order => order.symbol === symbol);
  const oppositeLevels = side === "BUY" ? lab.book.asks : lab.book.bids;
  const best = oppositeLevels[0];
  const liveTarget = target && lab.trader_orders?.find(order => order.sequence === target.sequence);
  const offline = !local && !navigator.onLine;
  const requested = Number(quantity);
  const crossingDepth = review && !target ? oppositeLevels.reduce((shares, level) => {
    const crosses = side === "BUY" ? Number(level.price) <= Number(price) : Number(level.price) >= Number(price);
    return crosses ? shares + level.quantity : shares;
  }, 0) : 0;
  const cancelledShares = review?.reduce((sum, reviewed) =>
    sum + (orders.find(order => order.order_id === reviewed.order_id)?.remaining ?? 0), 0) ?? 0;
  const fillEstimate = Math.min(requested, Math.max(0, crossingDepth - cancelledShares));

  useEffect(() => {
    if (!selection || selection === appliedSelection.current || busy) return;
    appliedSelection.current = selection;
    if (pending.current) return;
    if (!selection.order && !target && selection.side === side) return;
    setSide(selection.side);
    setTarget(selection.order);
    if (selection.order) setQuantity(String(selection.order.remaining));
    else if (target) setQuantity("");
    setPrice(selection.order?.price ?? "");
    setReview(null);
    setEditing(null);
    setError("");
    setNotice("");
  }, [selection, busy, side, target]);

  function clearTarget() {
    setTarget(undefined);
    setReview(null);
    setQuantity("");
    setPrice("");
    setError("");
  }

  function reviewOrder(event: FormEvent) {
    event.preventDefault();
    setError("");
    setNotice("");
    if (!funded) { void submit(); return; }
    if (target && (!liveTarget || Number(quantity) > liveTarget.remaining)) {
      setError(`This order changed. Review its current open ${units} or select another order.`);
      return;
    }
    if (side === "SELL" && availableShares !== undefined && Number(quantity) > availableShares) {
      setError(`You have ${number(availableShares)} ${units} available to sell. Open buys become holdings as they fill.`);
      return;
    }
    setReview(side === "SELL" ? orders.filter(order => order.side === "BUY" && Number(order.price) >= Number(price)) : []);
  }
  async function submit() {
    if (!local && !navigator.onLine) { setError("Reconnect before submitting a paper order."); return; }
    setBusy(true); setError(""); setNotice("");
    try {
      const intent = JSON.stringify({symbol, side, quantity: Number(quantity), price: kind === "market" ? null : price,
        ...(funded ? {confirmed: true, trade_type: tradeType, cancel_buy_ids: review?.map(order => order.order_id),
          take_sequence: target?.sequence} : {})});
      if (pending.current && pending.current.intent !== intent) throw new Error("The previous order is not confirmed. Restore its inputs and retry it before submitting a different order.");
      pending.current ??= {intent, body: JSON.stringify({order_id: `TV-${crypto.randomUUID()}`, ...JSON.parse(intent)}), key: crypto.randomUUID()};
      const result = await api<OrderResult>(orderPath, { method: "POST", body: pending.current.body, requestKey: pending.current.key });
      pending.current = null; setTarget(undefined); setQuantity(""); setReview(null); setNotice(describe(result)); await changed();
    }
    catch (cause) {
      if (cause instanceof ApiError && [400, 409, 422].includes(cause.status)) {
        pending.current = null;
        setReview(null);
        await changed();
      }
      setError(message(cause));
    } finally { setBusy(false); }
  }
  async function cancel(id: string) {
    if (!window.confirm(`Cancel the remaining ${units} on this order? Filled ${units} will stay in your trade history.`)) return;
    setBusy(true); setError("");
    try { await api(`${orderPath}/${encodeURIComponent(id)}`, { method: "DELETE" }); setNotice(`Remaining ${units} cancelled.`); if (editing?.order_id === id) setEditing(null); await changed(); }
    catch (cause) { setError(message(cause)); } finally { setBusy(false); }
  }
  async function amend(event: FormEvent) {
    event.preventDefault(); if (!editing) return;
    if (funded && !window.confirm(`Set the remaining quantity to ${editQuantity} ${units} at ${inr(editPrice)}?`)) return;
    setBusy(true); setError("");
    try { const result = await api<OrderResult>(`${orderPath}/${encodeURIComponent(editing.order_id)}`, { method: "PATCH", body: JSON.stringify({ quantity: Number(editQuantity), price: editPrice, ...(funded ? {confirmed: true} : {}) }) }); setNotice(`Amended ${describe(result)}`); setEditing(null); await changed(); }
    catch (cause) { setError(message(cause)); } finally { setBusy(false); }
  }
  return <section className="panel"><div className="panel-heading"><h2>Place an order · {asset}</h2>
    <MarketPrice quote={quote} compact perLot={Boolean(lotSize)} online={!offline} quoteError={quoteError} />
  </div>
    {lotSize && <p className="fine-print">1 lot = {lotSize} {asset}. All order prices are in virtual INR per lot.</p>}
    {target && <div className="detail-list" aria-label="Selected trader order">
      <p>{liveTarget ? `Order #${target.sequence} · ${number(liveTarget.remaining)} open at ${inr(target.price)}`
        : `Order #${target.sequence} has filled, changed, or been cancelled.`}</p>
      <button className="text-button" disabled={busy || Boolean(pending.current)} onClick={clearTarget}>Clear selected order</button>
    </div>}
    <form onSubmit={reviewOrder}><fieldset className="ticket-grid" disabled={busy || reviewing || offline || Boolean(target && !liveTarget)}>
      <label>Side<select value={side} disabled={Boolean(target)} onChange={event => setSide(event.target.value)}><option>BUY</option><option>SELL</option></select></label>
      <label>Type{funded ? <select value={tradeType} onChange={event => setTradeType(event.target.value as keyof typeof tradeTypeLabels)}>
        <option value="intraday">Intraday</option><option value="long_term">Long term</option>
      </select> : <select value={kind} onChange={event => setKind(event.target.value)}>
        <option value="limit">Limit</option><option value="market">Market</option>
      </select>}</label>
      <label>{label}<input type="number" inputMode="numeric" required min="1" max={liveTarget?.remaining ?? 1000000} step="1" placeholder="Enter quantity" value={quantity} onChange={event => setQuantity(event.target.value)} /></label>
      <label>{lotSize ? "Limit price per lot" : "Limit price"}<input aria-label="Limit price" type="number" required={kind === "limit"} disabled={kind === "market"} readOnly={Boolean(target)} min="0.01" step="0.01" placeholder="Enter a price" value={price} onChange={event => setPrice(event.target.value)} /></label>
      <button className="primary-button" type="submit">{busy ? "Processing…" : `${funded ? "Review" : "Submit"} ${side.toLowerCase()}`}</button>
    </fieldset>
      {funded && side === "SELL" && availableShares !== undefined && <p className="fine-print">{number(availableShares)} {units} available to sell.</p>}
      {funded && tradeType === "intraday" && <p className="fine-print">Close an Intraday paper position yourself before market close.</p>}
      <div className="title-actions">
        {!target && kind === "limit" && quote?.price != null && <button className="text-button quote-fill" type="button" disabled={busy || reviewing} onClick={() => setPrice(Number(quote.price).toFixed(2))}>Use market price as limit</button>}
        {!target && funded && best && <button className="text-button quote-fill" type="button" disabled={busy || reviewing} onClick={() => setPrice(Number(best.price).toFixed(2))}>Use best {side === "BUY" ? "ask" : "bid"} · {inr(best.price)}</button>}
      </div>
    </form>
    {review && <div className="confirmation" aria-label="Review paper order">
      <p><strong>{tradeTypeLabels[tradeType]}</strong> · {side} {quantity} {lotSize ? `lots of ${asset}` : asset} at a limit of {inr(price)}{lotSize && " per lot"}.</p>
      <p>{side === "BUY" ? "Maximum virtual cash needed" : "Order value at your limit"} <strong>{inr(requested * Number(price))}</strong></p>
      {target && <p>Match trader order #{target.sequence}. Any {units} you leave will stay open on that trader’s order.</p>}
      {!target && <p role="status"><strong>At current depth</strong> · {number(fillEstimate)} could fill now · {number(requested - fillEstimate)} would stay open. Quantities can change before confirmation.</p>}
      {!target && <p>Eligible trader orders fill first. Simulated depth can fill any remaining {units} within your limit.</p>}
      <MarketPrice quote={quote} compact perLot={Boolean(lotSize)} online={!offline} quoteError={quoteError} />
      {review.length > 0 && <p>This sell crosses {review.length} of your open buy orders. Confirm to cancel their {number(cancelledShares)} remaining {units} and submit the sell together.</p>}
      <button className="primary-button" disabled={busy || offline} onClick={() => void submit()}>{pending.current ? "Retry confirmed order" : review.length ? "Cancel matching buys and sell" : "Confirm order"}</button>
      <button className="secondary-button" disabled={busy || Boolean(pending.current)} onClick={() => setReview(null)}>Back</button>
    </div>}
    {notice && <p className="notice" role="status">{notice}</p>}{error && <p className="notice error" role="alert">{error}</p>}
    {editing && <form onSubmit={amend} className="order-amend"><h3>Amend {editing.order_id}</h3><p className="fine-print">This sets the new remaining quantity and price, resets time priority, and may match immediately.</p><fieldset className="ticket-grid" disabled={busy}><label>New remaining {units}<input type="number" required min="1" max="1000000" step="1" value={editQuantity} onChange={event => setEditQuantity(event.target.value)} /></label><label>New limit price<input aria-label="New limit price" type="number" required min="0.01" step="0.01" value={editPrice} onChange={event => setEditPrice(event.target.value)} /></label><button className="primary-button" type="submit">Save amendment</button><button className="secondary-button" type="button" onClick={() => setEditing(null)}>Keep current order</button></fieldset></form>}
    <h3>Active orders · {orders.length}</h3>{orders.length ? <ul className="v1-active-orders">{orders.map(order => <li key={order.order_id}>
      <strong>{order.side} · {number(order.remaining)} {units} at {inr(order.price)}</strong>
      <OrderStatus status="open" />
      <div className="title-actions">
        <button className="secondary-button" disabled={busy || reviewing} onClick={() => { setEditing(order); setEditQuantity(String(order.remaining)); setEditPrice(order.price); }}>Amend</button>
        <button className="secondary-button" disabled={busy || reviewing} onClick={() => void cancel(order.order_id)}>Cancel order</button>
      </div>
    </li>)}</ul> : <p className="workspace-copy">No active orders for this symbol.</p>}
    <p className="fine-print">{funded ? `Funded paper orders reserve virtual cash or ${units}. Open limit orders retain their price until filled, amended, or cancelled.` : "Market orders need opposite-side practice orders. Any unfilled market quantity expires."}</p>
  </section>;
}

export function SessionTools({ changed }: { changed: () => Promise<void> }) {
  const [confirm, setConfirm] = useState(false), [error, setError] = useState("");
  const [busy, setBusy] = useState(false), [notice, setNotice] = useState("");
  const [imported, setImported] = useState<{ version: number; events: unknown[] } | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  async function reset() { setBusy(true); setError(""); try { await api("/lab/reset", { method: "POST" }); await changed(); setConfirm(false); setNotice("Matching session cleared."); } catch (cause) { setError(message(cause)); } finally { setBusy(false); } }
  async function exportSession() { setBusy(true); try { download("tradevelocity-session.json", await api("/lab/export")); setError(""); } catch (cause) { setError(message(cause)); } finally { setBusy(false); } }
  async function readFile(file?: File) {
    setError(""); setImported(null); setConfirm(false);
    if (!file) return;
    try { if (file.size > 50_000_000) throw new Error("Session files must be smaller than 50 MB."); const payload = JSON.parse(await file.text()); if (![1,2].includes(payload.version) || !Array.isArray(payload.events)) throw new Error("Choose an exported TradeVelocity session JSON file."); setImported(payload); }
    catch (cause) { setError(message(cause)); }
    finally { if (fileInput.current) fileInput.current.value = ""; }
  }
  async function importSession() { setBusy(true); setError(""); try { await api("/lab/import", { method: "POST", body: JSON.stringify(imported) }); await changed(); setImported(null); setNotice("Session imported and replayed by the engine."); } catch (cause) { setError(message(cause)); } finally { setBusy(false); } }
  return <section className="panel"><div className="panel-heading"><div><div className="eyebrow">PERSISTENT WORKSPACE</div><h2>Your session, your records</h2><p className="fine-print">Orders are saved automatically. Export all commands or restore an exported session.</p></div><div className="title-actions"><button className="secondary-button" disabled={busy} onClick={() => void exportSession()}><Download size={15} /> Export session</button><button className="secondary-button" disabled={busy} onClick={() => fileInput.current?.click()}>Import session</button><button className="secondary-button" disabled={busy} onClick={() => { setConfirm(true); setImported(null); }}>Clear session</button><input ref={fileInput} type="file" accept=".json,application/json" hidden aria-label="Import session file" onChange={event => void readFile(event.target.files?.[0])} /></div></div>
    {confirm && <div className="confirmation"><p>Clear all orders and trade history in this session? Export first to keep your records.</p><button className="primary-button" disabled={busy} onClick={() => void reset()}>Confirm clear session</button><button className="secondary-button" disabled={busy} onClick={() => setConfirm(false)}>Keep session</button></div>}
    {imported && <div className="confirmation"><p>Replay {number(imported.events.length)} commands and replace the current orders and history? Export your current session first if needed.</p><button className="primary-button" disabled={busy} onClick={() => void importSession()}>Replace and import</button><button className="secondary-button" disabled={busy} onClick={() => setImported(null)}>Keep session</button></div>}
    {notice && <p className="notice" role="status">{notice}</p>}{error && <p className="notice error" role="alert">{error}</p>}
  </section>;
}

export function Watchdog({ symbol, shared }: { symbol: string; shared: boolean }) {
  const watchdogPath = shared ? "/exchange/watchdog" : "/lab/watchdog";
  const [report, setReport] = useState<WatchdogReport | null>(null), [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [reviewEvent, setReviewEvent] = useState<number | null>(null);
  const [review, setReview] = useState<AlertReview>({status: "reviewed", note: ""});
  const [saving, setSaving] = useState(false);
  const [lastUpdate, setLastUpdate] = useState<string | null>(null);
  const generation = useRef(0);
  async function refresh() {
    const current = ++generation.current; setBusy(true);
    try { const result = await api<WatchdogReport>(`${watchdogPath}?symbol=${encodeURIComponent(symbol)}`); if (current === generation.current) { setReport(result); setError(""); setLastUpdate(new Date().toLocaleTimeString()); } }
    catch (cause) { if (current === generation.current) setError(message(cause)); }
    finally { if (current === generation.current) setBusy(false); }
  }
  useEffect(() => { setReport(null); setReviewEvent(null); setLastUpdate(null); void refresh(); const timer = window.setInterval(refresh, 10000); return () => { window.clearInterval(timer); generation.current++; }; }, [symbol]);
  async function saveReview(event: FormEvent) {
    event.preventDefault(); setSaving(true); setError("");
    try { await api(`${watchdogPath}/reviews/${reviewEvent}?symbol=${encodeURIComponent(symbol)}`, {method: "PATCH", body: JSON.stringify(review)}); setReviewEvent(null); await refresh(); }
    catch (cause) { setError(message(cause)); } finally { setSaving(false); }
  }
  return <>
    <div className="section-title"><div><div className="eyebrow">AI EXECUTION MONITOR</div><h1>Market watchdog · {symbol}</h1><p>Review unusual activity from your submitted and matched orders.</p></div><div className="title-actions"><button className="secondary-button" disabled={busy} onClick={() => void refresh()}><RefreshCw size={15} className={busy ? "spin" : ""} /> Refresh</button><button className="secondary-button" disabled={!report} onClick={() => download("tradevelocity-watchdog.json", report)}><Download size={15} /> Export report</button></div></div>
    <div className="notice"><ShieldCheck size={18} /> AI monitors engine executions without changing matching decisions. Alerts suggest review, not proven fraud.</div>
    {report && <p className="fine-print">{report.method} · {report.model_version} · {report.calibration.fit_observations} fit observations + {report.calibration.cutoff_observations} cutoff observations. {report.calibration.baseline_warning} Scores are severity, not fraud probabilities.</p>}
    {error && <p className="notice error" role="alert">{error}</p>}
    <p className="fine-print">Last successful monitor refresh: {lastUpdate ?? "—"}{error && " · Report may be stale"}. {report ? `${report.flagged} total flagged; ${report.open_alerts} open in the latest 100-alert queue.` : "Waiting for a report."}</p>
    <div className="metric-grid four">{[["Executed-order observations", report?.observations ?? "—"], ["Baseline required", report?.baseline_size ?? 40], ["Later observations scored", report ? report.scored ?? 0 : "—"], ["Open review queue", report?.open_alerts ?? "—"]].map(([label, value]) => <div className="metric-card" key={label}><span className="metric-head">{label}</span><strong className="metric-value">{value}</strong></div>)}</div>
    <section className="panel"><div className="panel-heading"><div><div className="eyebrow">TRACEABLE ALERTS</div><h2>{report?.status === "warming_up" ? "Building the baseline" : "Execution review queue"}</h2></div><span className="venue-label">{report ? report.status === "monitoring" ? "MONITORING" : "WARMING UP" : "CONNECTING"}</span></div>
      {reviewEvent !== null && <form className="review-editor" onSubmit={saveReview}><h3>Review execution #{reviewEvent}</h3><label>Status<select aria-label="Review status" value={review.status} onChange={event => setReview({...review, status: event.target.value as AlertReview["status"]})}><option value="open">Open</option><option value="reviewed">Reviewed</option><option value="dismissed">Dismissed</option></select></label><label>Investigation notes<textarea aria-label="Investigation notes" maxLength={2000} value={review.note} onChange={event => setReview({...review, note: event.target.value})} /></label><div className="title-actions"><button className="primary-button" disabled={saving}>Save review</button><button className="secondary-button" type="button" disabled={saving} onClick={() => setReviewEvent(null)}>Keep current review</button></div></form>}
      {report?.alerts.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>EVENT / ORDER</th><th>PRICE</th><th>SHARES</th><th>SEVERITY</th><th>UNUSUAL MEASUREMENTS / DETECTORS</th><th>REVIEW</th></tr></thead><tbody>{report.alerts.slice().reverse().map(row => <tr key={row.event}><td>#{row.event} · {row.order_id}</td><td>{inr(row.price)}</td><td>{number(row.quantity)}</td><td>{row.score.toFixed(2)}</td><td>{row.reasons.join(", ").replaceAll("_", " ")}<p className="fine-print">{row.detectors.join(" + ").replaceAll("_", " ")}</p></td><td><span className="review-tag">{row.review.status}</span><p className="fine-print">{row.review.note}</p><button className="secondary-button" disabled={saving} onClick={() => { setReviewEvent(row.event); setReview(row.review.status === "open" ? {...row.review,status:"reviewed"} : row.review); }}>Review #{row.event}</button></td></tr>)}</tbody></table></div> : <div className="empty"><ShieldCheck size={30} /><strong>{report?.status === "monitoring" ? "No flagged executions" : "Waiting for executed orders"}</strong><p>{report?.observations ?? 0} observations collected. The first 40 establish a baseline; only later observations are scored.</p></div>}
      <p className="fine-print">{report?.note} The baseline's normality is an assumption. Listed measurements are deviations, not causal explanations, and scores are not probabilities.</p>
    </section>
  </>;
}

export function RealBenchmark() {
  const [rows, setRows] = useState<Measurement[]>([]), [busy, setBusy] = useState(false), [error, setError] = useState("");
  const [workload, setWorkload] = useState("mixed"), [count, setCount] = useState(1000);
  async function run() { setBusy(true); setError(""); try { setRows(await api<Measurement[]>("/experiments", { method: "POST", body: JSON.stringify({ workload, count }) })); } catch (cause) { setError(message(cause)); } finally { setBusy(false); } }
  return <><div className="section-title"><div><div className="eyebrow">ISOLATED ENGINE MEASUREMENTS</div><h1>Performance</h1><p>Compare indexed and linear books without changing your active session.</p></div><button className="secondary-button" disabled={!rows.length} onClick={() => download("tradevelocity-benchmark.json", rows)}><Download size={15} /> Export results</button></div><section className="panel"><div className="benchmark-controls"><label>Workload<select disabled={busy} value={workload} onChange={event => setWorkload(event.target.value)}><option value="mixed">Order submission & matching</option><option value="deep">Deep-book matching</option><option value="cancel">Cancellation</option></select></label><label>Commands<select disabled={busy} value={count} onChange={event => setCount(Number(event.target.value))}>{[100, 1000, 5000].map(value => <option key={value} value={value}>{number(value)}</option>)}</select></label><button className="primary-button" disabled={busy} onClick={() => void run()}>{busy ? <RefreshCw className="spin" size={16} /> : <Play size={16} />}{busy ? "Measuring…" : "Run benchmark"}</button></div><p className="fine-print">Generated measurement workloads run in isolated engines, never your orders. Three repetitions, checked for identical matching outcomes before timing. Throughput is machine-dependent.</p>{error && <p className="notice error" role="alert">{error}</p>}{rows.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>ENGINE</th><th>WORKLOAD</th><th>REPEAT</th><th>COMMANDS</th><th>SECONDS</th><th>COMMANDS / SEC</th><th>TRADES</th></tr></thead><tbody>{rows.map((row, index) => <tr key={index}><td>{row.engine}</td><td>{row.workload}</td><td>{row.repeat}</td><td>{number(row.commands)}</td><td>{row.seconds.toFixed(5)}</td><td>{number(Math.round(row.commands_per_second))}</td><td>{number(row.trades)}</td></tr>)}</tbody></table></div> : <p className="workspace-copy">Choose a workload to measure this machine. No fabricated results are displayed.</p>}</section></>;
}
