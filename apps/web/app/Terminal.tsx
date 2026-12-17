"use client";

import { useEffect, useRef, useState, type ReactNode } from "react";
import { useResource } from "../../../frontend/src/AdvancedPanels";
import { api, inr, number, tradeTime } from "../../../frontend/src/api";
import { MarketPrice, OrderTicket, type OrderSelection } from "../../../frontend/src/Trading";
import type { Company, Depth, History, Lab, Quote, SharedOrder } from "../../../frontend/src/types";
import type { Theme } from "./Appearance";
import { ChartStyle, ExchangeChartLink, MarketChart, type ChartMode } from "./MarketChart";
import { QuoteChart, useQuoteSession, type QuoteChartMode } from "./QuoteChart";

const quoteStyles = {baseline: "Baseline", line: "Line", area: "Area"};

export function DataState({error, retry, loading}: {error: string; retry: () => void; loading: string}) {
  return <div className="tv2-data-state" role={error ? "alert" : "status"}>
    {!error && <span className="tv2-loading-dot" aria-hidden="true" />}
    <span>{error || loading}</span>{error && <button className="tv2-button tv2-outline" onClick={retry}>Retry</button>}
  </div>;
}

function Levels({side, levels, units}: {side: "Bid" | "Ask"; levels: Depth[]; units: string}) {
  const max = Math.max(1, ...levels.map(level => level.quantity));
  return <div className={side === "Bid" ? "tv2-bids" : "tv2-asks"}>
    <div className="tv2-level"><span>{side} price</span><span>{units}</span></div>
    {levels.slice(0, 7).map(level => <div className="tv2-level" key={level.price}>
      <i style={{width: `${level.quantity / max * 100}%`}} /><strong>{inr(level.price)}</strong><span>{number(level.quantity)}</span>
    </div>)}
    {!levels.length && <p>No resting {side === "Bid" ? "bids" : "asks"}</p>}
  </div>;
}

function TraderOrderSide({side, orders, take, online, units}: {
  side: SharedOrder["side"]; orders: SharedOrder[]; take(order: SharedOrder): void; online: boolean; units: string;
}) {
  const [count, setCount] = useState(6);
  const buy = side === "BUY";
  const label = buy ? "Buy orders" : "Sell orders";
  const rows = orders.filter(row => row.side === side)
    .sort((a, b) => (buy ? Number(b.price) - Number(a.price) : Number(a.price) - Number(b.price))
      || a.sequence - b.sequence);
  return <div className={buy ? "tv2-bids" : "tv2-asks"}>
    <h3>{label} <span>{rows.length}</span></h3>
    {rows.length ? <table aria-label={label} className="tv2-trader-orders">
      <thead><tr><th>Limit price</th><th>Open {units.toLowerCase()}</th></tr></thead>
      <tbody>{rows.slice(0, count).map(row => <tr key={row.sequence}>
        <td><strong>{inr(row.price)}</strong><small>#{row.sequence}{row.own ? " · Your order" : ""}</small>
          {row.trader_label && <small>{row.trader_label}</small>}</td>
        <td><span>{number(row.remaining)}</span>{!row.own && <button type="button" className="text-button tv2-book-action"
          aria-label={`${buy ? "Sell to" : "Buy from"} order #${row.sequence}`} disabled={!online}
          onClick={() => take(row)}>{buy ? "Sell" : "Buy"}</button>}</td>
      </tr>)}</tbody>
    </table> : <p>No open trader {buy ? "bids" : "offers"}.</p>}
    {rows.length > count && <button className="text-button" onClick={() => setCount(value => value + 12)}>Show more {label.toLowerCase()}</button>}
  </div>;
}

export default function Terminal({symbol, company, funded, theme, revision, online, refresh, holdings, availableShares, cash, local = false, crypto}: {
  symbol: string; company?: Company; funded: boolean; theme: Theme; revision: number; online: boolean;
  refresh(): Promise<void>; holdings?: number; availableShares?: number; cash?: string; local?: boolean;
  crypto?: {asset: string; lotSize: string; chart: ReactNode};
}) {
  const [period, setPeriod] = useState("3M");
  const [view, setView] = useState<"history" | "intraday">("history");
  const [mode, setMode] = useState<ChartMode>("candles");
  const [quoteMode, setQuoteMode] = useState<QuoteChartMode>("baseline");
  const [average, setAverage] = useState(false);
  const [showVolume, setShowVolume] = useState(true);
  const [follow, setFollow] = useState(funded);
  const [refreshingDepth, setRefreshingDepth] = useState(false);
  const [quoteCycle, setQuoteCycle] = useState(0);
  const [depthError, setDepthError] = useState("");
  const [selection, setSelection] = useState<OrderSelection>();
  const units = crypto ? "Lots" : "Shares";
  const displaySymbol = crypto?.asset ?? symbol;
  const ticket = useRef<HTMLDivElement>(null);
  const current = encodeURIComponent(symbol);
  const book = useResource<Lab>(`/${funded ? "paper" : "lab"}?symbol=${current}`, revision);
  const reference = useResource<Quote>(`/quote/${current}`, quoteCycle);
  const chart = useResource<History>(!crypto && view === "history" ? `/companies/${current}?period=${period}` : null);
  const receivedQuote = reference.data ?? null;
  const quoteSession = useQuoteSession(symbol, crypto ? null : receivedQuote);
  const quote = receivedQuote?.kind === "intraday" && quoteSession &&
    Date.parse(receivedQuote.as_of ?? "") < quoteSession.points.at(-1)!.time * 1000 ? quoteSession.latest
      : receivedQuote ?? (reference.error ? {symbol, price: null, kind: "unavailable" as const, source: null, as_of: null} : null);
  const executions = book.data?.trades.filter(trade => trade.symbol === symbol).slice(-8).reverse() ?? [];
  const synced = online && !book.error && book.data != null;
  const quoteNote = !online ? "Quote checks paused while offline."
    : reference.error ? "The latest quote check failed."
    : receivedQuote?.kind !== "intraday" && quoteSession ? "Showing the last intraday observations. A newer intraday quote is unavailable."
    : "Checks every minute while this tab is visible. New timestamps appear as the provider updates.";

  function openTicket(side: OrderSelection["side"], order?: SharedOrder) {
    setSelection({side, order});
    ticket.current?.focus({preventScroll: true});
    ticket.current?.scrollIntoView({block: "start"});
  }

  function take(order: SharedOrder) {
    openTicket(order.side === "BUY" ? "SELL" : "BUY", order);
  }

  useEffect(() => {
    if (!online) return;
    const timer = window.setInterval(() => { if (!document.hidden) setQuoteCycle(count => count + 1); }, 60_000);
    return () => window.clearInterval(timer);
  }, [online]);

  useEffect(() => {
    if (!funded || !follow || !online || !quote?.simulation_supported || quote.price == null) return;
    const controller = new AbortController();
    api<{updated: boolean}>(`/paper/liquidity/${current}?follow=true`, {method: "POST", signal: controller.signal, timeoutMs: 20_000})
      .then(result => {
        if (controller.signal.aborted) return;
        setDepthError("");
        if (result.updated) void refresh();
      })
      .catch(error => { if (!controller.signal.aborted) setDepthError(error.message); });
    return () => controller.abort();
  }, [funded, follow, online, quote, current, refresh]);

  async function reloadDepth() {
    setRefreshingDepth(true);
    setDepthError("");
    try {
      await api(`/paper/liquidity/${current}`, {method: "POST", timeoutMs: 20_000});
      await refresh();
    } catch (error) {
      setDepthError(error instanceof Error ? error.message : "Simulated depth could not refresh.");
    } finally {
      setRefreshingDepth(false);
    }
  }

  return <>
    {!crypto && <div className="tv2-heading"><div><span className="tv2-kicker">NSE · {company?.sector ?? "Paper trading"}</span>
      <h1>{company?.name ?? symbol}</h1><p>{symbol} · {funded ? "Funded paper trading" : "Local practice session"}</p></div>
      <MarketPrice quote={quote} online={online} quoteError={Boolean(reference.error)} />
    </div>}
    {!online && <p className="tv2-info" role="status">You’re offline. Reconnect to submit an order.</p>}
    <div className="tv2-terminal" data-funded={funded}>
      {crypto ? crypto.chart : <section className="tv2-surface tv2-terminal-chart">
        <div className="tv2-panel-head"><h2>Price chart</h2><span className="tv2-badge">NSE · {symbol}</span></div>
        <div className="tv2-tabs" role="group" aria-label="Market chart view">
          <button aria-pressed={view === "history"} onClick={() => setView("history")}>Daily history</button>
          <button aria-pressed={view === "intraday"} onClick={() => setView("intraday")}>Intraday quotes</button>
        </div>
        {view === "history" ? <>
          <div className="tv2-chart-controls" role="group" aria-label="Daily chart options">
            {["1M", "3M", "6M", "1Y", "5Y"].map(value => <button key={value} aria-pressed={period === value} onClick={() => setPeriod(value)}>{value}</button>)}
            <ChartStyle mode={mode} setMode={setMode} />
            <label><input type="checkbox" checked={showVolume} onChange={event => setShowVolume(event.target.checked)} /> Volume</label>
            <label><input type="checkbox" checked={average} onChange={event => setAverage(event.target.checked)} /> SMA 20</label>
          </div>
          {chart.data?.history.length ? <>
            <MarketChart key={symbol + period} bars={chart.data.history} symbol={symbol} mode={mode} average={average} showVolume={showVolume} theme={theme} />
            <p className="tv2-source">{chart.data.source} · Adjusted daily candles through {chart.data.history.at(-1)?.date}.</p>
          </> : <DataState error={chart.error} retry={chart.reload} loading={chart.data ? "No bars for this period." : "Loading historical prices…"} />}
        </> : <>
          <div className="tv2-chart-controls" role="group" aria-label="Intraday chart options">
            <ChartStyle mode={quoteMode} setMode={value => setQuoteMode(value as QuoteChartMode)} styles={quoteStyles} />
            <button disabled={!online} onClick={reference.reload}>Refresh quote</button>
          </div>
          {quoteSession
            ? <QuoteChart key={`${symbol}-${quoteSession.date}-${quoteSession.source}`} session={quoteSession} symbol={symbol} mode={quoteMode} theme={theme} />
            : <DataState error={reference.error} retry={reference.reload} loading={quote ? "No intraday quote is available. View daily history or open the exchange chart below." : "Checking for an intraday quote…"} />}
          <p className="tv2-source">{quoteNote}{reference.error && quoteSession && " Showing the last observations."}</p>
        </>}
        {!local && (company || quote?.simulation_supported) && <ExchangeChartLink symbol={symbol} copyOnly={navigator.userAgent.includes("Electron/")} />}
      </section>}
      <div className="tv2-terminal-ticket" id="paper-order-ticket" ref={ticket} tabIndex={-1}>
        {funded && <div className="tv2-ticket-balance"><span>Available <strong>{cash == null ? "—" : inr(cash)}</strong></span><span>{units} held <strong>{holdings == null ? "—" : number(holdings)}</strong></span></div>}
        {!book.data ? <DataState error={book.error} retry={book.reload} loading="Loading simulated order book…" />
          : <><OrderTicket key={symbol} symbol={symbol} lab={book.data} changed={refresh} quote={quote} shared={funded} funded={funded}
            local={local} availableShares={availableShares} selection={selection} lotSize={crypto?.lotSize} quoteError={Boolean(reference.error)} />
          <section className="tv2-surface tv2-depth"><div className="tv2-panel-head"><h2>Price depth</h2><span className="tv2-badge">Simulated</span></div>
            <Levels side="Ask" levels={book.data.book.asks} units={units} /><Levels side="Bid" levels={book.data.book.bids} units={units} />
          </section></>}
      </div>
      {funded && <section className="tv2-surface tv2-shared-orders" aria-label="Shared trader orders">
        <div className="tv2-panel-head"><h2>Shared trader orders · {displaySymbol}</h2>
          <div className="tv2-order-actions" role="group" aria-label={`Trade ${displaySymbol}`}>
            <button type="button" className="tv2-button tv2-buy-action" aria-controls="paper-order-ticket"
              aria-label={`Buy ${displaySymbol}`} disabled={!synced} onClick={() => openTicket("BUY")}>Buy <span>{displaySymbol}</span></button>
            <button type="button" className="tv2-button tv2-sell-action" aria-controls="paper-order-ticket"
              aria-label={`Sell ${displaySymbol}`} disabled={!synced} onClick={() => openTicket("SELL")}>Sell <span>{displaySymbol}</span></button>
          </div>
        </div>
        <p>Open paper bids and offers from all traders. Choose Buy or Sell on a row to trade at its displayed price.</p>
        {book.error && <DataState error="Shared orders may be out of date. Refresh to trade from the book." retry={book.reload} loading="" />}
        {book.data?.trader_orders ? <div className="tv2-shared-order-sides">
          <TraderOrderSide side="BUY" orders={book.data.trader_orders} take={take} online={synced} units={units} />
          <TraderOrderSide side="SELL" orders={book.data.trader_orders} take={take} online={synced} units={units} />
        </div> : !book.error && <DataState error="" retry={book.reload} loading="Loading shared orders…" />}
      </section>}
      <section className="tv2-surface tv2-terminal-executions">
        <div className="tv2-panel-head"><h2>Recent executions</h2><span className="tv2-badge">Simulated fills</span></div>
        {executions.length ? <div className="tv2-table-scroll"><table className="tv2-table">
          <thead><tr><th>Time</th><th>Price{crypto && " per lot"}</th><th>{units}</th></tr></thead>
          <tbody>{executions.map(trade => <tr key={trade.trade_id}>
            <td>{tradeTime(trade.timestamp)}</td><td>{inr(trade.price)}</td><td>{number(trade.quantity)}</td>
          </tr>)}</tbody></table></div> : <p>{book.data ? `No executions for ${displaySymbol} yet.` : "Waiting for order book data."}</p>}
      </section>
    </div>
    {funded && <div className="tv2-liquidity">
      <label><input type="checkbox" checked={follow} onChange={event => setFollow(event.target.checked)} /> Follow provider quotes</label>
      <button className="tv2-button tv2-outline" disabled={!online || !quote?.simulation_supported || quote.price == null || refreshingDepth}
        onClick={() => void reloadDepth()}>{refreshingDepth ? "Refreshing…" : "Refresh simulated depth"}</button>
      <span>Simulated depth follows supported quotes outside the open trader book. Your confirmed limits keep their prices.</span>
      {depthError && <span role="alert">{depthError}</span>}
    </div>}
  </>;
}
