"""Cached, read-only USD spot market data from Kraken."""

from datetime import datetime, timezone
from decimal import Decimal, ROUND_HALF_UP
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
LOT_SIZES = {"BTC": "0.001", "ETH": "0.01", "SOL": "0.1", "XRP": "1", "ADA": "1", "DOGE": "1"}
PAPER_SYMBOLS = {f"CRYPTO-{symbol}": symbol for symbol in ASSETS}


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
                     "day_change": (price / opened - 1) * 100, "volume": finite(quote["v"][1]),
                     "lot_size": LOT_SIZES[symbol]})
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
        self.locks = {symbol: Lock() for symbol in ("", "fx", *ASSETS)}
        self.cache: dict[str, dict] = {}
        self.next_fetch: dict[str, float] = {}

    def read(self, symbol: str = "") -> dict:
        with self.locks[symbol]:
            now = monotonic()
            if now >= self.next_fetch.get(symbol, 0):
                self.next_fetch[symbol] = now + 30
                try:
                    data = self.exchange_rate() if symbol == "fx" else daily_bars(symbol) if symbol else ticker_rows()
                    if data:
                        self.cache[symbol] = {"data": data, "as_of": datetime.now(timezone.utc).isoformat(),
                                              "source": "Kraken", "stale": False}
                        self.next_fetch[symbol] = monotonic() + (3600 if symbol == "fx" else 300 if symbol else 30)
                    elif symbol in self.cache:
                        self.cache[symbol]["stale"] = True
                except (OSError, KeyError, TypeError, ValueError, OverflowError, IndexError):
                    if symbol in self.cache:
                        self.cache[symbol]["stale"] = True
            return self.cache.get(symbol, {}).copy()

    @staticmethod
    def exchange_rate() -> dict:
        with urlopen("https://api.frankfurter.dev/v1/latest?base=USD&symbols=INR", timeout=5) as response:
            data = json.load(response)
        rate = finite(data["rates"]["INR"])
        age = (datetime.now(timezone.utc).date() - datetime.fromisoformat(data["date"]).date()).days
        if rate <= 0 or not 0 <= age <= 7:
            raise ValueError("USD/INR reference rate unavailable")
        return {"rate": rate, "date": data["date"]}

    def paper_quote(self, symbol: str) -> dict:
        coin = PAPER_SYMBOLS[symbol]
        spot = self.read()
        fx = self.read("fx")
        for row in spot.get("data", []):
            if row["symbol"] == coin and fx and not fx["stale"] and not spot["stale"]:
                rate = fx["data"]["rate"]
                price = (Decimal(str(row["price"])) * Decimal(str(rate)) * Decimal(LOT_SIZES[coin])).quantize(
                    Decimal("0.01"), rounding=ROUND_HALF_UP)
                if price >= Decimal("0.02"):
                    return {"symbol": symbol, "price": float(price), "kind": "intraday", "as_of": spot["as_of"],
                            "source": f'Kraken · Frankfurter FX {fx["data"]["date"]}', "simulation_supported": True}
        return {"symbol": symbol, "price": None, "kind": "unavailable", "as_of": None, "source": None,
                "simulation_supported": False}
