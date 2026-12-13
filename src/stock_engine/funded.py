"""Cash and inventory rules for the funded paper venue."""

from decimal import Decimal
import re
from uuid import uuid4

from .account_summary import account_portfolio
from .crypto_market import PAPER_SYMBOLS
from .models import Side
from .session import ExchangeSession

VIRTUAL_MAKER = "tradevelocity-virtual-maker"


class SharedOrderChanged(ValueError):
    pass


def matching_trader_orders(exchange: ExchangeSession, owner: str, symbol: str, side: str,
                          quantity: int, price: str, take_sequence: int | None = None) -> tuple[str, ...]:
    """Keep price-time priority within the trader book before using simulated liquidity."""
    limit = Decimal(price)
    buy = side == Side.BUY

    def eligible(order):
        counterparty = exchange.owners.get(order["order_id"])
        resting = Decimal(order["price"])
        return (counterparty not in (None, VIRTUAL_MAKER, owner) and order["side"] != side
                and (resting <= limit if buy else resting >= limit))

    candidates = [order for order in exchange.engine.active_orders(symbol) if eligible(order)]
    if take_sequence is not None:
        for order in candidates:
            if order["sequence"] == take_sequence and Decimal(order["price"]) == limit and order["remaining"] >= quantity:
                return (order["order_id"],)
        raise SharedOrderChanged("This trader order has changed or filled. Select an open bid or offer and review the current shares.")

    candidates.sort(key=lambda order: (Decimal(order["price"]) * (1 if buy else -1), order["sequence"]))
    matched = []
    for order in candidates:
        matched.append(order["order_id"])
        quantity -= order["remaining"]
        if quantity <= 0:
            break
    return tuple(matched)


def validate_limit(exchange: ExchangeSession, owner: str, symbol: str, side: str, quantity: int,
                   price: str, credits: list[dict], replacing: dict | None = None,
                   cancel_buy_ids: list[str] | None = None):
    if not re.fullmatch(r"[0-9]{1,10}(?:\.[0-9]{1,2})?", price):
        raise ValueError("Enter a limit price with up to ten whole digits and two decimal places")
    symbol, side, price = exchange.engine._validate(symbol, side, quantity, price)
    if price is None:
        raise ValueError("Enter a limit price")
    active = exchange.engine.active_orders(symbol)
    mine = [order for order in active if exchange.owners.get(order["order_id"]) == owner
            and (not replacing or order["order_id"] != replacing["order_id"])]
    crossing = set()
    for order in mine:
        resting_price = Decimal(order["price"])
        crosses = price >= resting_price if side == Side.BUY else price <= resting_price
        if order["side"] != side.value and crosses:
            crossing.add(order["order_id"])
    approved = set(cancel_buy_ids or ())
    if approved and (side != Side.SELL or approved != crossing):
        raise ValueError("Your open buys changed. Review the sell order again.")
    if crossing - approved:
        raise ValueError("Your own open order crosses this price. Cancel the conflicting order before continuing.")
    portfolio = account_portfolio(exchange, owner, {}, credits)
    if side == Side.BUY:
        available = Decimal(portfolio["available_cash"])
        if replacing:
            available += Decimal(replacing["price"]) * replacing["remaining"]
        if price * quantity > available:
            raise ValueError("Insufficient available virtual cash after open orders")
    else:
        owned = next((row["quantity"] for row in portfolio["holdings"] if row["symbol"] == symbol), 0)
        reserved = sum(order["remaining"] for order in mine if order["side"] == "SELL")
        if quantity > owned - reserved:
            units = "lots" if symbol in PAPER_SYMBOLS else "shares"
            raise ValueError(f"Insufficient available {units}. Open buy orders become holdings only when they fill.")


def refresh_virtual_depth(exchange: ExchangeSession, symbol: str, price: Decimal):
    """Keep maker orders visible and leave all user orders under user control."""
    if price < Decimal("0.02"):
        raise ValueError("The reference price is too small for paper depth")
    gap = max(Decimal("0.01"), (price * Decimal("0.0015")).quantize(Decimal("0.01")))
    bid, ask = price - gap, price + gap
    tick = Decimal("0.01")
    for order in exchange.engine.active_orders(symbol):
        if exchange.owners.get(order["order_id"]) == VIRTUAL_MAKER:
            exchange.cancel_order(order["order_id"])
        elif order["side"] == "BUY":
            ask = max(ask, Decimal(order["price"]) + tick)
        else:
            bid = min(bid, Decimal(order["price"]) - tick)
    for side, level in (("BUY", bid), ("SELL", ask)):
        if level > 0:
            exchange.place_order(f"SIM-{uuid4()}", symbol, side, 100, str(level), owner=VIRTUAL_MAKER)
