"use client";

import { useEffect, useState } from "react";
import { useResource } from "../../../frontend/src/AdvancedPanels";
import { number, tradeTime } from "../../../frontend/src/api";
import type { Theme } from "./Appearance";
import { formatUsd, MarketChart, type ChartBar } from "./MarketChart";
import { PriceChange } from "./MarketViews";
import { DataState } from "./Terminal";

type Snapshot<T> = {data: T; source: string; as_of: string; stale: boolean};
type CryptoQuote = {symbol: string; name: string; price: number; day_change: number; volume: number};

export default function CryptoMarkets({theme}: {theme: Theme}) {
  const [symbol, setSymbol] = useState("BTC");
  const [revision, setRevision] = useState(0);
  const quotes = useResource<Snapshot<CryptoQuote[]>>("/crypto", revision);
  const history = useResource<Snapshot<ChartBar[]>>(`/crypto/${symbol}`);
  useEffect(() => {
    const timer = window.setInterval(() => { if (!document.hidden) setRevision(value => value + 1); }, 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const selected = quotes.data?.data.find(row => row.symbol === symbol);

  return <>
    <div className="tv2-heading"><div><h1>Crypto Markets</h1><p>Kraken spot prices in USD. Crypto markets are view-only.</p></div></div>
    <section className="tv2-surface">
      <div className="tv2-panel-head"><h2>Spot prices</h2><button className="tv2-button tv2-outline" onClick={quotes.reload}>Refresh prices</button></div>
      {(!quotes.data || quotes.error) && <DataState error={quotes.error} retry={quotes.reload} loading="Loading crypto quotes…" />}
      {quotes.data && <>
        <div className="tv2-table-scroll"><table className="tv2-table">
          <thead><tr><th>Asset</th><th>USD price</th><th>Since UTC open</th><th>24h volume (units)</th></tr></thead>
          <tbody>{quotes.data.data.map(row => <tr key={row.symbol}>
            <td><button className="tv2-symbol-link" aria-pressed={symbol === row.symbol} onClick={() => setSymbol(row.symbol)}>
              <span><strong>{row.symbol}</strong><small>{row.name}</small></span>
            </button></td>
            <td>{formatUsd(row.price)}</td><td><PriceChange value={row.day_change} /></td><td>{number(row.volume)}</td>
          </tr>)}</tbody>
        </table></div>
        <p className="tv2-source">{quotes.data.source} · Retrieved {tradeTime(quotes.data.as_of)}{(quotes.data.stale || quotes.error) && " · Showing last available quotes"}</p>
      </>}
    </section>
    <section className="tv2-surface">
      <div className="tv2-panel-head"><h2>{selected?.name ?? symbol} / USD chart</h2><span className="tv2-badge">90 daily candles</span></div>
      {history.data ? <>
        <MarketChart key={symbol} bars={history.data.data} symbol={symbol} theme={theme} currency="USD" />
        <p className="tv2-source">{history.data.source} · Closed UTC candles through {history.data.data.at(-1)?.date}{history.data.stale && " · Showing last available candles"}</p>
      </> : <DataState error={history.error} retry={history.reload} loading="Loading daily candles…" />}
    </section>
  </>;
}
