"use client";

import { useEffect, useState } from "react";
import { useResource, type Wallet } from "../../../frontend/src/AdvancedPanels";
import { number, tradeTime } from "../../../frontend/src/api";
import type { Theme } from "./Appearance";
import { formatUsd, MarketChart, type ChartBar } from "./MarketChart";
import { PriceChange } from "./MarketViews";
import Terminal, { DataState } from "./Terminal";

type Snapshot<T> = {data: T; source: string; as_of: string | null; stale: boolean};
type CryptoQuote = {symbol: string; name: string; price: number | null; day_change: number | null; volume: number | null; lot_size: string};

export default function CryptoMarkets({theme, wallet, bookRevision, online, refresh}: {
  theme: Theme; wallet?: Wallet; bookRevision: number; online: boolean; refresh(): Promise<void>;
}) {
  const [symbol, setSymbol] = useState("BTC");
  const [revision, setRevision] = useState(0);
  const quotes = useResource<Snapshot<CryptoQuote[]>>("/crypto", revision);
  const history = useResource<Snapshot<ChartBar[]>>(`/crypto/${symbol}`);
  useEffect(() => {
    const timer = window.setInterval(() => { if (!document.hidden) setRevision(value => value + 1); }, 30_000);
    return () => window.clearInterval(timer);
  }, []);
  const selected = quotes.data?.data.find(row => row.symbol === symbol);
  const paperSymbol = `CRYPTO-${symbol}`;
  const position = wallet?.holdings.find(row => row.symbol === paperSymbol);
  const chart = <section className="tv2-surface tv2-terminal-chart">
    <div className="tv2-panel-head"><h2>{selected?.name ?? symbol} / USD chart</h2><span className="tv2-badge">Daily history</span></div>
    {history.data ? <>
      <MarketChart key={symbol} bars={history.data.data} symbol={symbol} theme={theme} currency="USD" />
      <p className="tv2-source">{history.data.source} · Closed UTC candles through {history.data.data.at(-1)?.date}
        {(history.data.stale || history.error || !online) && " · Showing last available candles"}</p>
    </> : <DataState error={history.error} retry={history.reload} loading="Loading daily candles…" />}
  </section>;

  return <>
    <div className="tv2-heading"><div><h1>Crypto Markets</h1><p>Track USD spot prices and trade with the same virtual INR balance as your stocks.</p></div></div>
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
            <td>{row.price == null ? "—" : formatUsd(row.price)}</td><td><PriceChange value={row.day_change} /></td><td>{row.volume == null ? "—" : number(row.volume)}</td>
          </tr>)}</tbody>
        </table></div>
        <p className="tv2-source">{quotes.data.source} · {quotes.data.as_of ? `Retrieved ${tradeTime(quotes.data.as_of)}` : "Spot prices temporarily unavailable"}{quotes.data.as_of && (quotes.data.stale || quotes.error) && " · Showing last available quotes"}</p>
      </>}
    </section>
    {selected?.lot_size ? <Terminal key={paperSymbol} symbol={paperSymbol} funded theme={theme} revision={bookRevision}
      online={online} refresh={refresh} crypto={{asset: symbol, lotSize: selected.lot_size, chart}} cash={wallet?.available_cash}
      holdings={wallet ? position?.quantity ?? 0 : undefined} availableShares={wallet ? position?.available_quantity ?? 0 : undefined} /> : chart}
  </>;
}
