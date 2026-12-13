"""Cached, read-only USD spot market data from Kraken."""

from datetime import datetime, timezone
import json
import math
from threading import Lock
from time import monotonic
from urllib.parse import urlencode
from urllib.request import urlopen


ASSETS = {
    "BTC": ("Bitcoin", "XBTUSD", "XXBTZUSD"),
    "ETH": ("Ethereum", "ETHUSD", "XETHZUSD"),
    "SOL": ("Solana", "SOLUSD", "SOLUSD"),
    "XRP": ("XRP", "XRPUSD", "XXRPZUSD"),
    "ADA": ("Cardano", "ADAUSD", "ADAUSD"),
    "DOGE": ("Dogecoin", "DOGEUSD", "XDGUSD"),
}


def kraken(endpoint: str, **params) -> dict:
    url = f"https://api.kraken.com/0/public/{endpoint}?{urlencode(params)}"
    with urlopen(url, timeout=5) as response:
        payload = json.load(response)
    if payload["error"]:
        raise ValueError("Kraken could not supply market data")
    return payload["result"]


def finite(raw) -> float:
    result = float(raw)
    if not math.isfinite(result):
        raise ValueError("Nonfinite price data")
    return result


def ticker_rows() -> list[dict]:
    data = kraken("Ticker", pair=",".join(pair for _, pair, _ in ASSETS.values()))
    rows = []
    for symbol, (name, pair, key) in ASSETS.items():
        quote = data.get(key) or data.get(pair)
        if not quote:
            continue
        price, opened = finite(quote["c"][0]), finite(quote["o"])
        if price <= 0 or opened <= 0:
            continue
        rows.append({"symbol": symbol, "name": name, "price": price,
                     "day_change": (price / opened - 1) * 100, "volume": finite(quote["v"][1])})
    return rows


def daily_bars(symbol: str) -> list[dict]:
    _, pair, key = ASSETS[symbol]
    data = kraken("OHLC", pair=pair, interval=1440)
    rows = data.get(key) or data.get(pair) or []
    return [{"date": datetime.fromtimestamp(row[0], timezone.utc).date().isoformat(),
             "open": finite(row[1]), "high": finite(row[2]), "low": finite(row[3]),
             "close": finite(row[4]), "volume": finite(row[6])}
            for row in rows[-91:-1]]  # Kraken always includes the unclosed candle last.


class CryptoMarket:
    def __init__(self):
        self.lock = Lock()
        self.cache: dict[str, dict] = {}
        self.next_fetch: dict[str, float] = {}

    def read(self, symbol: str = "") -> dict:
        with self.lock:
            now = monotonic()
            if now >= self.next_fetch.get(symbol, 0):
                self.next_fetch[symbol] = now + 30
                try:
                    data = daily_bars(symbol) if symbol else ticker_rows()
                    if data:
                        self.cache[symbol] = {"data": data, "as_of": datetime.now(timezone.utc).isoformat(),
                                              "source": "Kraken", "stale": False}
                        self.next_fetch[symbol] = monotonic() + (300 if symbol else 30)
                    elif symbol in self.cache:
                        self.cache[symbol]["stale"] = True
                except (OSError, KeyError, TypeError, ValueError, OverflowError, IndexError):
                    if symbol in self.cache:
                        self.cache[symbol]["stale"] = True
            return self.cache.get(symbol, {}).copy()
