import { useEffect, useRef, useState, type ReactNode } from "react";
import { api, ApiError, inr, number, tradeTime } from "./api";
import { OrderStatus, tradeTypeLabels } from "./Trading";
import type { Company } from "./types";

export function PaperAccountStrip({symbol, revision}: {symbol: string; revision: number}) {
  const {data, error} = useResource<Wallet>("/account/portfolio", revision);
  return <section className="panel" aria-label="Demo demat account">
    <h2>Demo demat account</h2>
    {data ? <div className="detail-list">
      <div><span>Available virtual cash</span><strong>{inr(data.available_cash)}</strong></div>
      <div><span>Cash reserved for orders</span><strong>{inr(data.reserved)}</strong></div>
      <div><span>{symbol} shares held</span><strong>{number(data.holdings.find(row => row.symbol === symbol)?.quantity ?? 0)}</strong></div>
    </div> : <p role="status">{error || "Loading demo balances…"}</p>}
  </section>;
}

export type Wallet = {
  cash: string; available_cash: string; reserved: string; equity: string; invested: string;
  realized: string; unrealized: string; contributed: string; withdrawn?: string; holdings_value: string; market_as_of: string; market_source: string;
  holdings: {symbol: string; quantity: number; available_quantity?: number; lot_size?: string; average_cost: string; mark: string; mark_source: string; mark_as_of?: string | null; value: string; pnl: string}[];
  activity: {id: string; amount: string; timestamp: string | null; description: string; symbol?: string}[];
};

export type Profile = {revision: number; name: string; watchlists: {name: string; symbols: string[]}[]};
export type Executions = {unread: number; items: {id: number; symbol: string; price: number; quantity: number; timestamp: string | null; read: boolean}[]};
type Journal = {total: number; orders: {
  order_id: string; symbol: string; side: string; order_type: string; requested_price: string | null;
  trade_type?: keyof typeof tradeTypeLabels | null;
  filled_quantity: number; remaining_quantity: number; average_fill_price: string | null; timestamp: string | null; status: string;
}[]};
export type Analyst = {
  symbol: string; company: string; as_of: string; source: string; stale: boolean; signal: string;
  recommendation: string; recommendation_reason: string; evidence: string[]; risk_flags: string[]; macd_histogram: number;
  forecast: {horizon: string; method: string; reference_price: number; point: number; lower: number; upper: number;
    change_pct: number; interval_target: number; calibration_samples: number; ridge_mae_pct: number; baseline_mae_pct: number} | null;
};

const errorText = (error: unknown) => error instanceof Error ? error.message : "The request could not be completed.";

export function useResource<T>(path: string | null, revision = 0) {
  const [result, setResult] = useState<{path: string; data: T}>();
  const [error, setError] = useState("");
  const [refreshCount, retry] = useState(0);
  useEffect(() => {
    if (!path) return;
    const controller = new AbortController();
    api<T>(path, {signal: controller.signal}).then(data => {
      if (!controller.signal.aborted) { setResult({path, data}); setError(""); }
    }).catch(cause => { if (!controller.signal.aborted) setError(errorText(cause)); });
    return () => controller.abort();
  }, [path, revision, refreshCount]);
  return {data: result?.path === path ? result.data : undefined, error: path ? error : "", reload: () => retry(value => value + 1)};
}

function Header({title, children}: {title: string; children?: ReactNode}) {
  return <div className="section-title"><div><h1>{title}</h1>{children && <p>{children}</p>}</div></div>;
}

function Metrics({items}: {items: [string, string | number][]}) {
  return <div className="metric-grid four">{items.map(([label, value]) => <div className="metric-card" key={label}>
    <span className="metric-head">{label}</span><strong className="metric-value">{value}</strong>
  </div>)}</div>;
}

export function PaperPortfolio({funds, revision}: {funds: boolean; revision: number}) {
  const wallet = useResource<Wallet>("/account/portfolio", revision);
  const [input, setInput] = useState("");
  const [review, setReview] = useState(false);
  const [action, setAction] = useState<"add" | "withdraw">("add");
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");
  const [failure, setFailure] = useState("");
  const pending = useRef<{amount: number; key: string} | null>(null);
  const withdrawing = action === "withdraw";
  async function moveFunds() {
    setBusy(true); setFailure("");
    const draft = pending.current ?? {amount: Number(input), key: crypto.randomUUID()};
    pending.current = draft;
    try {
      await api(withdrawing ? "/account/funds/withdraw" : "/account/funds", {method: "POST", body: JSON.stringify({amount: draft.amount}), requestKey: draft.key});
      pending.current = null;
      setNotice(`${withdrawing ? "Withdrew" : "Added"} ${inr(draft.amount)} in virtual funds.`);
      setInput(""); setReview(false); wallet.reload();
    } catch (error) {
      if (error instanceof ApiError && error.status < 500) pending.current = null;
      setFailure(errorText(error));
    } finally { setBusy(false); }
  }
  const data = wallet.data;
  const availableCash = Number(data?.available_cash ?? 0);
  return <><Header title={funds ? "Virtual funds" : "Portfolio"}>{funds ? "Manage the virtual INR in your paper trading account." : "Funded paper trading account · INR"}</Header>
    {wallet.error && <div className="notice error" role="alert"><span>{wallet.error}</span><button type="button" className="secondary-button" onClick={wallet.reload}>Retry balance</button></div>}
    {!data && !wallet.error && <p role="status">Loading account…</p>}
    {data && (funds ? <>
      <section className="panel wallet-funds" aria-label="Virtual cash balance and transfers">
        <div className="wallet-balances">
          <h2>Cash balance</h2>
          <dl>
            <div className="wallet-available"><dt>Available cash</dt><dd>{inr(data.available_cash)}</dd></div>
            <div><dt>Reserved for open buys</dt><dd>{inr(data.reserved)}</dd></div>
            <div><dt>Total virtual cash</dt><dd>{inr(data.cash)}</dd></div>
          </dl>
          <p className="fine-print">Available cash can be used for a new order or withdrawn from the simulator.</p>
        </div>
        <div className="wallet-transfer">
          <h2>Move virtual funds</h2>
          <div className="wallet-actions" role="group" aria-label="Wallet action">
            {(["add", "withdraw"] as const).map(value => <button key={value} className={action === value ? "primary-button" : "secondary-button"}
              type="button"
              aria-pressed={action === value} disabled={review || busy} onClick={() => { setAction(value); setInput(""); setFailure(""); setNotice(""); }}>
              {value === "add" ? "Add virtual funds" : "Withdraw virtual funds"}
            </button>)}
          </div>
          {review ? <div className="confirmation wallet-review" aria-label="Review virtual funds transfer">
            <strong>{withdrawing ? "Review withdrawal" : "Review top-up"}</strong>
            <dl>
              <div><dt>{withdrawing ? "Withdrawal" : "Top-up"}</dt><dd>{inr(input)}</dd></div>
              <div><dt>Available cash after transfer</dt><dd>{inr(availableCash + (withdrawing ? -1 : 1) * Number(input))}</dd></div>
            </dl>
            <div className="wallet-actions">
              <button type="button" className="primary-button" disabled={busy} onClick={() => void moveFunds()}>
                {busy ? "Processing…" : pending.current ? "Retry transfer" : withdrawing ? "Confirm withdrawal" : "Confirm top-up"}
              </button>
              <button type="button" className="secondary-button" disabled={busy || Boolean(pending.current)} onClick={() => setReview(false)}>Edit amount</button>
            </div>
          </div> : <form className="wallet-form" onSubmit={event => { event.preventDefault(); setNotice(""); setFailure(""); setReview(true); }}>
            <label htmlFor="wallet-amount">Amount in INR</label>
            <input id="wallet-amount" type="number" inputMode={withdrawing ? "decimal" : "numeric"} required min={withdrawing ? 0.01 : 1000}
              max={withdrawing ? availableCash : 1000000} step={withdrawing ? 0.01 : 1}
              aria-describedby="wallet-amount-help" placeholder={withdrawing ? "0.00" : "0"} value={input}
              disabled={busy || (withdrawing && availableCash < 0.01)} onChange={event => setInput(event.target.value)} />
            <p id="wallet-amount-help" className="fine-print">{withdrawing
              ? `${inr(data.available_cash)} available to withdraw.`
              : `Enter ${inr(1000, 0)} to ${inr(1000000, 0)} in whole rupees.`}</p>
            <button className="primary-button" disabled={busy || (withdrawing && availableCash < 0.01)}>
              {withdrawing ? "Review withdrawal" : "Review top-up"}
            </button>
          </form>}
          {notice && <p className="notice" role="status">{notice}</p>}
          {failure && <p className="notice error" role="alert">{failure}</p>}
        </div>
      </section>
      <section className="panel wallet-activity">
        <h2>Wallet activity</h2>
        <p className="fine-print">{inr(data.contributed)} credited in total, including your starting cash.</p>
        {data.activity.length ? <ul>
          {[...data.activity].sort((a, b) => (b.timestamp ?? "").localeCompare(a.timestamp ?? "")).map(row =>
            <li key={row.id}><div><strong>{row.description}{row.symbol && ` · ${row.symbol}`}</strong><small>{tradeTime(row.timestamp)}</small></div>
              <strong className={Number(row.amount) > 0 ? "wallet-credit" : undefined}>{Number(row.amount) > 0 && "+"}{inr(row.amount)}</strong></li>)}
        </ul> : <p className="workspace-copy">Fills, top-ups, and withdrawals will appear here.</p>}
      </section>
    </> : <>
      <Metrics items={[["Account value", inr(data.equity)], ["Holdings value", inr(data.holdings_value)], ["Realized P&L", inr(data.realized)], ["Unrealized P&L", inr(data.unrealized)]]} />
      <section className="panel"><h2>Holdings</h2>
        <p className="fine-print">{data.market_source} · Daily prices through {data.market_as_of}. Practice symbols use the last simulated fill.</p>
        {data.holdings.length ? <div className="table-scroll"><table className="data-table"><thead><tr><th>Symbol</th><th>Quantity</th><th>Average cost</th><th>Reference</th><th>Value</th><th>Open P&L</th></tr></thead><tbody>
          {data.holdings.map(row => <tr key={row.symbol}><td>{row.lot_size ? row.symbol.slice("CRYPTO-".length) : row.symbol}</td>
            <td>{number(row.quantity)}{row.lot_size ? ` lots · ${(row.quantity * Number(row.lot_size)).toLocaleString("en-IN", {maximumFractionDigits: 3})} coins` : " shares"}</td>
            <td>{inr(row.average_cost)}{row.lot_size && " / lot"}</td>
            <td>{inr(row.mark)}{row.lot_size && " / lot"} · {row.mark_as_of ? `Provider quote · ${tradeTime(row.mark_as_of)}` : row.mark_source === "daily_close" ? "Daily close" : "Simulated fill"}</td><td>{inr(row.value)}</td><td>{inr(row.pnl)}</td></tr>)}
        </tbody></table></div> : <p className="workspace-copy">Holdings appear when a buy order fills in the funded book.</p>}
      </section>
    </>)}
  </>;
}

export function Ledger({hosted, revision}: {hosted: boolean; revision: number}) {
  const [venue, setVenue] = useState(hosted ? "/paper" : "/lab");
  const [offset, setOffset] = useState(0);
  const [status, setStatus] = useState("pending");
  const [canceling, setCanceling] = useState("");
  const [feedback, setFeedback] = useState({message: "", error: false});
  const journal = useResource<Journal>(`${venue}/order-history?offset=${offset}&status=${status}`, revision);
  async function cancel(order: Journal["orders"][number]) {
    if (!window.confirm(`Cancel the remaining ${order.remaining_quantity} ${order.symbol.startsWith("CRYPTO-") ? "lots" : "shares"} of ${order.symbol}?`)) return;
    setCanceling(order.order_id);
    setFeedback({message: "", error: false});
    try {
      await api(`${venue}/orders/${encodeURIComponent(order.order_id)}`, {method: "DELETE"});
      setFeedback({message: `Cancelled the remaining quantity of ${order.symbol}.`, error: false});
    } catch (error) {
      setFeedback({message: errorText(error), error: true});
    } finally {
      setCanceling("");
      setOffset(0);
      journal.reload();
    }
  }
  return <><Header title="Orders">Track how each order was handled by the matching engine.</Header>
    {hosted && <label className="v1-inline">Order book<select value={venue} onChange={event => { setVenue(event.target.value); setOffset(0); }}>
      <option value="/paper">Funded paper book</option><option value="/exchange">Shared practice book</option><option value="/lab">Private practice archive</option>
    </select></label>}
    <section className="panel order-ledger">
      <div className="title-actions" role="group" aria-label="Order status">
        {[["pending", "Pending"], ["completed", "Completed"], ["closed", "Cancelled / expired"], ["all", "All orders"]].map(([value, label]) =>
          <button key={value} className={status === value ? "primary-button" : "secondary-button"} aria-pressed={status === value}
            onClick={() => { setOffset(0); setStatus(value); }}>{label}</button>)}
      </div>
      {feedback.message && <p className={feedback.error ? "notice error" : "notice"} role={feedback.error ? "alert" : "status"}>{feedback.message}</p>}
      {journal.error && <p className="notice error" role="alert">{journal.error}</p>}
      {!journal.data && !journal.error && <p role="status">Loading orders…</p>}
      {journal.data && <>
      {journal.data.orders.length ? <div className="table-scroll"><table className="data-table order-ledger-table" role="table" aria-label="Order history">
        <thead><tr><th scope="col">Symbol</th><th scope="col">Status</th><th scope="col">Side</th><th scope="col">Type</th>
          <th scope="col">Limit</th><th scope="col">Filled</th><th scope="col">Open</th><th scope="col">Average fill</th>
          <th scope="col">Time</th>{venue !== "/lab" && <th scope="col">Action</th>}</tr></thead>
        <tbody>{journal.data.orders.map(row => <tr key={row.order_id} role="row">
          <td role="cell" className="ledger-symbol"><strong>{row.symbol}</strong></td>
          <td role="cell" className="ledger-status"><OrderStatus status={row.status} /></td>
          <td role="cell" data-label="Side">{row.side === "BUY" ? "Buy" : row.side === "SELL" ? "Sell" : row.side}</td>
          <td role="cell" data-label="Type">{row.trade_type ? tradeTypeLabels[row.trade_type] : row.order_type === "limit" ? "Limit" : "Market"}</td>
          <td role="cell" data-label="Limit">{row.requested_price ? inr(row.requested_price) : "—"}</td>
          <td role="cell" data-label="Filled">{number(row.filled_quantity)}</td>
          <td role="cell" data-label="Open">{number(row.remaining_quantity)}</td>
          <td role="cell" data-label="Average fill">{row.average_fill_price ? inr(row.average_fill_price) : "—"}</td>
          <td role="cell" data-label="Time" className="ledger-time">{tradeTime(row.timestamp)}</td>
          {venue !== "/lab" && <td role="cell" className="ledger-action" data-inactive={!row.remaining_quantity}>
            {row.remaining_quantity > 0 && <button className="secondary-button" type="button" disabled={Boolean(canceling)} onClick={() => void cancel(row)}>
              {canceling === row.order_id ? "Cancelling…" : "Cancel order"}
            </button>}
          </td>}
        </tr>)}</tbody>
      </table></div> : <p className="workspace-copy">{status === "pending" ? "No pending orders." : status === "completed" ? "No completed orders." : status === "closed" ? "No cancelled or expired orders." : "No orders in this book yet."}</p>}
      {journal.data.total > 50 && <div className="title-actions">
        <button className="secondary-button" disabled={!offset} onClick={() => setOffset(value => Math.max(0, value - 50))}>Previous orders</button>
        <button className="secondary-button" disabled={offset + 50 >= journal.data.total} onClick={() => setOffset(value => value + 50)}>Next orders</button>
      </div>}</>}
    </section>
  </>;
}

export function Inbox({revision}: {revision: number}) {
  const inbox = useResource<Executions>("/account/notifications", revision);
  const [error, setError] = useState("");
  async function mark() {
    try { await api("/account/notifications/read", {method: "POST"}); inbox.reload(); setError(""); }
    catch (cause) { setError(errorText(cause)); }
  }
  return <><Header title="Notifications">Recent fills and read status across your signed-in devices.</Header>
    <section className="panel">
      <div className="panel-heading"><h2>Executions {inbox.data && `· ${inbox.data.unread} unread`}</h2>
        <button className="secondary-button" disabled={!inbox.data?.unread} onClick={() => void mark()}>Mark all read</button></div>
      {(error || inbox.error) && <p className="notice error" role="alert">{error || inbox.error}</p>}
      {inbox.data?.items.map(row => <div className="v1-notification" key={row.id}><strong>{row.symbol} · {row.quantity} {row.symbol.startsWith("CRYPTO-") ? "lots" : "shares"} at {inr(row.price)}</strong><span>{row.read ? "Read" : "Unread"} · {tradeTime(row.timestamp)}</span></div>)}
      {inbox.data && !inbox.data.items.length && <p className="workspace-copy">There are no funded paper fills yet.</p>}
    </section></>;
}

export function EditLists({profile, save, select, companies = []}: {
  profile: Profile; save(draft: Profile): Promise<Profile>; select(symbol: string): void; companies?: Company[];
}) {
  const [draft, setDraft] = useState(profile);
  const [selected, setSelected] = useState(0);
  const [stock, setStock] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);
  const list = draft.watchlists[selected] ?? draft.watchlists[0];
  function update(patch: Partial<typeof list>) {
    setDraft(value => ({...value, watchlists: value.watchlists.map((row, index) => index === selected ? {...row, ...patch} : row)}));
  }
  const query = stock.trim().toLowerCase();
  const matches = query ? companies.filter(company =>
    `${company.symbol} ${company.name}`.toLowerCase().includes(query)).slice(0, 6) : [];
  function addStock(symbol: string) {
    if (list.symbols.includes(symbol)) { setNotice(`${symbol} is already in this watchlist.`); return; }
    if (list.symbols.length >= 50) { setNotice("This watchlist holds up to 50 symbols."); return; }
    update({symbols: [...list.symbols, symbol]});
    setStock("");
    setNotice(`Added ${symbol} to the draft. Save watchlists to sync.`);
  }
  async function commit() {
    setBusy(true);
    try { setDraft(await save(draft)); setNotice("Saved to your account."); }
    catch (cause) { setNotice(errorText(cause)); }
    finally { setBusy(false); }
  }
  return <><Header title="Watchlists">Saved lists follow your account across devices.</Header><section className="panel">
    <div className="v1-inline"><label>List<select value={selected} onChange={event => setSelected(Number(event.target.value))}>{draft.watchlists.map((row, index) => <option key={index} value={index}>{row.name}</option>)}</select></label>
      <button className="secondary-button" disabled={draft.watchlists.length >= 12} onClick={() => {
        setSelected(draft.watchlists.length);
        setDraft({...draft, watchlists: [...draft.watchlists, {name: `New list ${draft.watchlists.length + 1}`, symbols: []}]});
      }}>New list</button>
      <button className="secondary-button" disabled={draft.watchlists.length === 1} onClick={() => {
        setDraft({...draft, watchlists: draft.watchlists.filter((_, index) => index !== selected)}); setSelected(0);
      }}>Remove list</button></div>
    <label className="v1-inline">List name<input value={list.name} maxLength={50} onChange={event => update({name: event.target.value})} /></label>
    <form className="v1-fit-form" onSubmit={event => {
      event.preventDefault();
      const exact = matches.find(company => company.name.toLowerCase() === query || company.symbol.toLowerCase() === query);
      if (exact) addStock(exact.symbol);
      else if (matches.length === 1) addStock(matches[0].symbol);
      else if (!matches.length && /^[a-z][a-z0-9.&-]{0,15}$/.test(query)) addStock(query.toUpperCase());
      else setNotice("Choose a company from the results or enter its NSE symbol.");
    }}>
      <label>Company name or symbol<input required maxLength={80} placeholder="e.g. Reliance Industries" value={stock} onChange={event => setStock(event.target.value)} /></label>
      <button className="secondary-button">Add stock</button>
    </form>
    {matches.length > 0 && <ul className="v1-active-orders" aria-label="Matching companies">
      {matches.map(company => <li key={company.symbol}><span><strong>{company.name}</strong> · {company.symbol}</span>
        <button className="secondary-button" onClick={() => addStock(company.symbol)}>Add {company.symbol}</button></li>)}
    </ul>}
    {list.symbols.map((symbol, index) => <div key={symbol} className="v1-symbol">
      <button className="text-button" onClick={() => select(symbol)}>{companies.find(company => company.symbol === symbol)?.name ?? ""} <small>{symbol}</small></button>
      <button className="secondary-button" disabled={!index} aria-label={`Move ${symbol} up`} onClick={() => {
        const symbols = [...list.symbols]; [symbols[index - 1], symbols[index]] = [symbols[index], symbols[index - 1]]; update({symbols});
      }}>Move up</button>
      <button className="secondary-button" aria-label={`Remove ${symbol}`} onClick={() => update({symbols: list.symbols.filter(item => item !== symbol)})}>Remove</button>
    </div>)}
    <div className="title-actions"><button className="primary-button" disabled={busy} onClick={() => void commit()}>Save watchlists</button>
      {profile.revision !== draft.revision && <button className="secondary-button" onClick={() => { setDraft(profile); setSelected(0); setNotice(""); }}>Load saved lists</button>}</div>
    {notice && <p role="status" className="notice">{notice}</p>}
  </section></>;
}

export function AnalystPage({symbol}: {symbol: string}) {
  const {data, error} = useResource<Analyst>(`/analyst/${encodeURIComponent(symbol)}`);
  return <><Header title="AI Analyst">{symbol} · Data, signals and a one-session forecast.</Header>
    {error && <p className="notice error" role="alert">{error}</p>}
    {!data && !error && <p role="status">Analysing daily data…</p>}
    {data && <>
      <Metrics items={[["Paper signal", data.recommendation], ["Historical trend", data.signal], ["MACD histogram", data.macd_histogram], ["Data through", data.as_of]]} />
      <section className="panel"><h2>{data.company}</h2><p>{data.recommendation_reason}</p>
        {data.evidence.map(item => <p key={item} className="workspace-copy">{item}</p>)}
        {data.risk_flags.map(item => <p key={item} className="fine-print">{item}</p>)}
        <p className="fine-print">{data.source} · {data.as_of}</p>
      </section>
      {data.forecast && <section className="panel"><h2>{data.stale ? "Historical forecast" : data.forecast.horizon}</h2>
        <p>{data.forecast.method} · Reference {inr(data.forecast.reference_price)}</p>
        <Metrics items={[["Lower estimate", inr(data.forecast.lower)], ["Point estimate", inr(data.forecast.point)], ["Upper estimate", inr(data.forecast.upper)], ["Estimated change", `${data.forecast.change_pct}%`]]} />
        <p className="fine-print">The range targets {data.forecast.interval_target}% coverage using {data.forecast.calibration_samples} separate historical errors. Market changes can move results outside the range.</p>
        <p className="fine-print">Model selection mean absolute log-return error: ridge {data.forecast.ridge_mae_pct}% · baseline {data.forecast.baseline_mae_pct}%.</p>
      </section>}
    </>}
  </>;
}
