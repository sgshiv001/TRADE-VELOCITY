from hashlib import sha256
import os
from pathlib import Path
from secrets import token_urlsafe
from uuid import uuid4

from fastapi.testclient import TestClient
import pytest
from starlette.websockets import WebSocketDisconnect

from stock_engine.api import create_app
from stock_engine.security import COOKIE, SecuritySettings
from stock_engine.signup_verification import BrevoEmail, digest


ORIGIN = "https://tradevelocity.test"
PASSWORD = "test-only long password"


@pytest.fixture
def backend(tmp_path):
    url = os.environ.get("TRADEVELOCITY_TEST_DATABASE_URL")
    if not url:
        pytest.skip("Requires an isolated PostgreSQL database")

    def create():
        return create_app(data_dir=tmp_path, serve_frontend=False, database_url=url,
                          security=SecuritySettings("accounts", ORIGIN))
    return create


def register(client):
    username = "trader_" + uuid4().hex[:16]
    response = client.post("/api/auth/register", json={"username": username.upper(), "password": PASSWORD})
    assert response.status_code == 201
    cookie = response.headers["set-cookie"].lower()
    assert all(part in cookie for part in ("httponly", "secure", "samesite=strict", "path=/"))
    trader = client.get("/api/auth/status").json()["trader"]
    assert trader["username"] == username
    assert trader["tutorial_seen"] is False
    return trader


def test_browser_approved_desktop_session_is_separate_and_single_use(backend):
    app = backend()
    desktop = TestClient(app, base_url=ORIGIN)
    browser = TestClient(app, base_url=ORIGIN)
    trader = register(browser)
    verifier = token_urlsafe(32)
    response = desktop.post("/api/auth/desktop/start", json={
        "challenge": sha256(verifier.encode()).hexdigest(), "view": "trader",
    })
    assert response.status_code == 201
    grant = response.json()
    approval = {"request_id": grant["request_id"], "code": grant["code"]}
    exchange = {"request_id": grant["request_id"], "verifier": verifier}
    assert desktop.post("/api/auth/desktop/exchange", json=exchange).status_code == 202
    assert desktop.post("/api/auth/desktop/approve", json=approval).status_code == 401
    assert browser.post("/api/auth/desktop/approve", json=approval).status_code == 403
    assert browser.post("/api/auth/desktop/approve", headers={"Origin": ORIGIN}, json=approval).is_success
    assert desktop.post("/api/auth/desktop/exchange", json={**exchange, "verifier": token_urlsafe(32)}).status_code == 404
    approved = desktop.post("/api/auth/desktop/exchange", json=exchange)
    assert approved.is_success
    desktop_token = approved.json()["token"]
    assert desktop_token != browser.cookies.get(COOKIE)
    desktop.cookies.set(COOKIE, desktop_token)
    assert desktop.get("/api/auth/status").json()["trader"] == trader
    assert desktop.post("/api/auth/desktop/exchange", json=exchange).status_code == 404
    assert desktop.post("/api/auth/logout").is_success
    assert browser.get("/api/auth/status").json()["authenticated"]


def test_trader_cannot_approve_an_admin_desktop_signin(backend):
    app = backend()
    browser = TestClient(app, base_url=ORIGIN)
    register(browser)
    desktop = TestClient(app, base_url=ORIGIN)
    verifier = token_urlsafe(32)
    response = desktop.post("/api/auth/desktop/start", json={
        "challenge": sha256(verifier.encode()).hexdigest(), "view": "admin",
    })
    grant = response.json()
    approval = {"request_id": grant["request_id"], "code": grant["code"]}
    assert browser.post("/api/auth/desktop/approve", headers={"Origin": ORIGIN}, json=approval).status_code == 403
    assert desktop.post("/api/auth/desktop/exchange", json={
        "request_id": grant["request_id"], "verifier": verifier,
    }).status_code == 202


def test_trader_data_and_tutorial_persist_across_server_restart(backend):
    client = TestClient(backend(), base_url=ORIGIN)
    assert client.get("/api/ready").json() == {"status": "ready", "storage": "postgresql"}
    assert client.post("/api/session").status_code == 401
    trader = register(client)
    workspace = trader["workspace_id"]
    headers = {"X-Session-ID": workspace}
    order = {"order_id": "S1", "symbol": "ACME", "side": "SELL", "quantity": 5, "price": "100"}
    assert client.post("/api/lab/orders", headers=headers, json=order).is_success
    assert client.post("/api/auth/tutorial").json() == {"tutorial_seen": True}
    token = client.cookies.get(COOKIE)

    restarted = TestClient(backend(), base_url=ORIGIN, cookies={COOKIE: token})
    assert restarted.get("/api/auth/status").json()["trader"]["tutorial_seen"] is True
    assert restarted.post("/api/session").json()["session_id"] == workspace
    assert restarted.get("/api/lab?symbol=ACME", headers=headers).json()["orders"][0]["remaining"] == 5
    assert restarted.post("/api/auth/logout").is_success
    old_session = TestClient(restarted.app, base_url=ORIGIN, cookies={COOKIE: token})
    assert old_session.get("/api/lab", headers=headers).status_code == 401
    assert restarted.post("/api/auth/login", json={"username": trader["username"], "password": PASSWORD}).is_success
    assert restarted.get("/api/auth/status").json()["trader"]["workspace_id"] == workspace


def test_accounts_cannot_read_modify_or_subscribe_to_other_workspaces(backend):
    app = backend()
    first = TestClient(app, base_url=ORIGIN)
    second = TestClient(app, base_url=ORIGIN)
    mine = register(first)["workspace_id"]
    theirs = register(second)["workspace_id"]
    assert mine != theirs
    wrong_workspace = {"X-Session-ID": theirs}
    assert first.get("/api/lab", headers=wrong_workspace).status_code == 401
    assert first.post("/api/lab/reset", headers=wrong_workspace).status_code == 401
    assert first.post("/api/session", headers=wrong_workspace).json()["session_id"] == mine
    socket_headers = {"Host": "tradevelocity.test", "Origin": ORIGIN,
                      "Cookie": f"{COOKIE}={first.cookies.get(COOKIE)}"}
    with pytest.raises(WebSocketDisconnect):
        with first.websocket_connect(f"/api/live?session_id={theirs}", headers=socket_headers):
            pytest.fail("An account received another trader's live subscription")
    with first.websocket_connect(f"/api/live?session_id={mine}", headers=socket_headers) as socket:
        assert socket.receive_json() == {"type": "connected", "revision": 0}


def test_bad_sign_in_and_duplicate_registration(backend):
    client = TestClient(backend(), base_url=ORIGIN)
    trader = register(client)
    assert client.post("/api/auth/logout").is_success
    username = trader["username"]
    assert client.post("/api/auth/register", json={"username": username, "password": PASSWORD}).status_code == 409
    invalid_password = "x" * 129
    invalid_request = client.post("/api/auth/login", json={"username": username, "password": invalid_password})
    assert invalid_request.status_code == 422
    assert invalid_password not in invalid_request.text
    assert client.post("/api/auth/login", json={"username": username, "password": "wrong"}).status_code == 401
    assert client.get("/api/auth/status").json()["authenticated"] is False


@pytest.fixture
def verified_backend(backend, monkeypatch):
    pytest.importorskip("alembic")
    from alembic import command
    from alembic.config import Config

    class TestDelivery:
        def __init__(self):
            self.sent = {}

        def send_code(self, email, code):
            self.sent[email.lower()] = code

    root = Path(__file__).resolve().parents[1]
    config = Config(str(root / "alembic.ini"))
    config.set_main_option("script_location", str(root / "db_migrations"))
    with monkeypatch.context() as migration_environment:
        migration_environment.setenv("DATABASE_URL", os.environ["TRADEVELOCITY_TEST_DATABASE_URL"])
        command.upgrade(config, "head")

    legacy_app = backend()
    legacy_app.state.accounts.check()
    delivery = TestDelivery()
    monkeypatch.setenv("TRADEVELOCITY_SIGNUP_OTP", "1")
    monkeypatch.setenv("TRADEVELOCITY_SIGNUP_OTP_SECRET", "test-only signup verification secret key")
    monkeypatch.setattr(BrevoEmail, "from_environment", lambda: delivery)
    return backend(), legacy_app, delivery


def signup_contacts():
    uid = uuid4()
    return {"username": "otp_" + uid.hex[:18], "email": f"OTP-{uid.hex}@example.com"}


def test_email_code_is_required_and_consumed_at_registration(verified_backend):
    app, legacy_app, delivery = verified_backend
    previous = register(TestClient(legacy_app, base_url=ORIGIN))
    client = TestClient(app, base_url=ORIGIN)
    assert client.get("/api/auth/status").json()["signup_verification_required"] is True
    assert client.post("/api/auth/login", json={"username": previous["username"], "password": PASSWORD}).is_success
    assert client.get("/api/account/contact").json() == {"verified_email": None}
    assert client.post("/api/auth/logout").is_success
    assert client.get("/api/account/contact").status_code == 401
    contact = signup_contacts()
    credentials = {"username": contact["username"], "password": PASSWORD}
    for path in ("/api/auth/register", "/api/auth/device/register"):
        assert client.post(path, json=credentials).status_code == 400
    response = client.post("/api/auth/signup/start", json=contact)
    assert response.status_code == 201
    token = response.json()["verification_token"]
    assert client.post("/api/auth/signup/start", json=contact).status_code == 429
    code = delivery.sent[contact["email"].lower()]
    wrong_code = "000000" if code != "000000" else "111111"
    details = {**credentials, "verification_token": token, "email_code": wrong_code, "agreement_version": "2026-12-13"}
    assert client.post("/api/auth/register", json={**details, "username": "other_trader"}).status_code == 400
    assert client.post("/api/auth/register", json=details).status_code == 400
    assert client.get("/api/auth/status").json()["authenticated"] is False
    details["email_code"] = code
    registered = client.post("/api/auth/register", json=details)
    assert registered.status_code == 201
    assert "httponly" in registered.headers["set-cookie"].lower()
    identity = client.get("/api/auth/status").json()["trader"]
    assert identity["username"] == contact["username"]
    assert "email" not in identity and "phone" not in identity
    account_contact = client.get("/api/account/contact", params={"username": previous["username"]})
    assert account_contact.headers["cache-control"] == "no-store"
    assert account_contact.json() == {"verified_email": contact["email"].lower()}
    assert client.post("/api/auth/register", json=details).status_code == 400
    with app.state.store.connect() as connection:
        record = connection.execute("SELECT email, phone FROM trader_verified_contacts WHERE username=%s",
                                    (identity["username"],)).fetchone()
        agreement = connection.execute("SELECT agreement_version, agreement_accepted_at FROM trader_accounts WHERE username=%s",
                                       (identity["username"],)).fetchone()
    assert record == (contact["email"].lower(), None)
    assert agreement[0] == "2026-12-13" and agreement[1] is not None
    assert client.post("/api/auth/logout").is_success
    assert client.post("/api/auth/login", json={"identifier": contact["email"], "password": PASSWORD}).is_success
    assert client.get("/api/auth/status").json()["trader"]["workspace_id"] == identity["workspace_id"]


def test_device_registration_requires_a_fresh_challenge(verified_backend):
    app, _, delivery = verified_backend
    client = TestClient(app, base_url=ORIGIN)
    contact = signup_contacts()
    challenge = client.post("/api/auth/signup/start", json=contact)
    assert challenge.status_code == 201
    payload = {"username": contact["username"], "password": PASSWORD, "email_code": delivery.sent[contact["email"].lower()],
               "verification_token": challenge.json()["verification_token"]}
    with app.state.store.connect() as connection:
        connection.execute("UPDATE signup_verifications SET expires_at = now() WHERE token_digest = %s",
                           (digest(payload["verification_token"]),))
    assert client.post("/api/auth/device/register", json=payload).status_code == 400
    contact = signup_contacts()
    challenge = client.post("/api/auth/signup/start", json=contact)
    assert challenge.status_code == 201
    payload.update(username=contact["username"], verification_token=challenge.json()["verification_token"],
                   email_code=delivery.sent[contact["email"].lower()])
    result = client.post("/api/auth/device/register", json=payload)
    assert result.status_code == 201
    assert "set-cookie" not in result.headers
    token = result.json()["token"]
    assert client.get("/api/auth/status", headers={"Authorization": f"Bearer {token}"}).json()["authenticated"] is True


def test_shared_depth_updates_both_traders_and_survives_restart(backend, monkeypatch):
    app = backend()
    buyer = TestClient(app, base_url=ORIGIN)
    seller = TestClient(app, base_url=ORIGIN)
    outsider = TestClient(app, base_url=ORIGIN)
    buyer_trader, seller_trader, outsider_trader = map(register, (buyer, seller, outsider))
    symbol = "QA" + uuid4().hex[:12].upper()
    buyer_headers = {"X-Session-ID": buyer_trader["workspace_id"], "Idempotency-Key": "order-1"}
    seller_headers = {"X-Session-ID": seller_trader["workspace_id"], "Idempotency-Key": "order-1"}
    outsider_headers = {"X-Session-ID": outsider_trader["workspace_id"]}
    order = {"order_id": "personal-reference", "symbol": symbol, "side": "BUY",
             "quantity": 10, "price": "1800"}
    socket_headers = {"Host": "tradevelocity.test", "Origin": ORIGIN,
                      "Cookie": f"{COOKIE}={seller.cookies.get(COOKIE)}"}
    with seller.websocket_connect(f"/api/live?session_id={seller_trader['workspace_id']}",
                                  headers=socket_headers) as socket:
        assert socket.receive_json()["type"] == "connected"
        placed = buyer.post("/api/exchange/orders", headers=buyer_headers, json=order)
        assert placed.is_success, placed.text
        assert socket.receive_json() == {"type": "exchange_changed"}
    assert buyer.post("/api/exchange/orders", headers=buyer_headers, json=order).json() == placed.json()
    order_id = placed.json()["order_id"]
    state = seller.get(f"/api/exchange?symbol={symbol}", headers=seller_headers).json()
    assert state["book"]["bids"] == [{"price": "1800", "quantity": 10, "orders": 1}]
    assert state["orders"] == []
    assert seller.delete(f"/api/exchange/orders/{order_id}", headers=seller_headers).status_code == 404
    assert seller.patch(f"/api/exchange/orders/{order_id}", headers=seller_headers,
                        json={"quantity": 20, "price": "1800"}).status_code == 404
    fill = seller.post("/api/exchange/orders", headers=seller_headers,
                       json={**order, "side": "SELL", "quantity": 5, "price": "1799"})
    assert fill.is_success, fill.text
    assert fill.json()["filled"] == 5
    assert float(fill.json()["trades"][0]["price"]) == 1800
    assert buyer.get("/api/exchange/trades", headers=buyer_headers).json()["total"] == 1
    assert seller.get("/api/exchange/trades", headers=seller_headers).json()["total"] == 1
    assert outsider.get("/api/exchange/trades", headers=outsider_headers).json()["total"] == 0
    assert seller.get(f"/api/lab?symbol={symbol}", headers=seller_headers).json()["book"]["bids"] == []

    monkeypatch.setenv("TRADEVELOCITY_ADMIN_USERNAME", buyer_trader["username"])
    restarted = backend()
    buyer_after = TestClient(restarted, base_url=ORIGIN, cookies={COOKIE: buyer.cookies.get(COOKIE)})
    seller_after = TestClient(restarted, base_url=ORIGIN, cookies={COOKIE: seller.cookies.get(COOKIE)})
    state = buyer_after.get(f"/api/exchange?symbol={symbol}", headers=buyer_headers).json()
    assert state["book"]["bids"][0]["quantity"] == state["orders"][0]["remaining"] == 5
    assert seller_after.post("/api/auth/activity").is_success
    assert seller_after.get("/api/admin/activity").status_code == 403
    assert buyer_after.get("/api/auth/status").json()["trader"]["admin"] is True
    report = buyer_after.get("/api/admin/activity").json()
    row = next(user for user in report["users"] if user["username"] == seller_trader["username"])
    assert row["active"] and row["orders"] == row["executions"] == 1
    assert set(row) == {"username", "active", "last_active_at", "orders", "executions"}


def test_funded_trader_orders_are_visible_and_match_across_accounts(backend, monkeypatch):
    from datetime import datetime, timezone
    from stock_engine.companies import COMPANIES
    from stock_engine.market_data import MarketQuotes

    symbol = "QA" + uuid4().hex[:12].upper()
    monkeypatch.setitem(COMPANIES, symbol, COMPANIES["RELIANCE"])
    monkeypatch.setattr(MarketQuotes, "lookup", lambda *args, **kwargs: {
        "price": 1800, "as_of": datetime.now(timezone.utc).isoformat(), "source": "Test fixture",
    })
    app = backend()
    buyer, seller, outsider = (TestClient(app, base_url=ORIGIN) for _ in range(3))
    buyer_trader, seller_trader = register(buyer), register(seller)
    buyer_headers = {"X-Session-ID": buyer_trader["workspace_id"]}
    seller_headers = {"X-Session-ID": seller_trader["workspace_id"]}
    path = f"/api/paper?symbol={symbol}"
    assert outsider.get(path).status_code == 401
    assert buyer.get("/api/admin/activity").status_code == 403
    assert seller.get("/api/admin/activity").status_code == 403

    def place(client, headers, side, quantity, price):
        result = client.post("/api/paper/orders", headers={**headers, "Idempotency-Key": uuid4().hex}, json={
            "order_id": uuid4().hex, "symbol": symbol, "side": side, "quantity": quantity,
            "price": price, "confirmed": True,
        })
        assert result.is_success, result.text
        return result.json()

    assert seller.post(f"/api/paper/liquidity/{symbol}", headers=seller_headers).is_success
    assert buyer.get(path, headers=buyer_headers).json()["trader_orders"] == []
    assert place(seller, seller_headers, "BUY", 50, "1802.70")["filled"] == 50
    offer = place(seller, seller_headers, "SELL", 6, "1804")
    assert offer["remaining"] == 6
    observed = buyer.get(path, headers=buyer_headers).json()
    assert observed["orders"] == []
    sell_row, = observed["trader_orders"]
    assert sell_row == {"sequence": sell_row["sequence"], "side": "SELL", "price": "1804", "remaining": 6,
                        "own": False, "trader_label": sell_row["trader_label"]}
    assert seller_trader["username"] not in sell_row["trader_label"]

    socket_headers = {"Host": "tradevelocity.test", "Origin": ORIGIN,
                      "Cookie": f"{COOKIE}={seller.cookies.get(COOKIE)}"}
    with seller.websocket_connect(f"/api/live?session_id={seller_trader['workspace_id']}", headers=socket_headers) as socket:
        assert socket.receive_json()["type"] == "connected"
        bid = place(buyer, buyer_headers, "BUY", 100, "1800")
        assert bid["remaining"] == 100
        assert socket.receive_json() == {"type": "exchange_changed"}
        visible = seller.get(path, headers=seller_headers).json()
        assert [order["order_id"] for order in visible["orders"]] == [offer["order_id"]]
        _, bid_row = visible["trader_orders"]
        assert bid_row == {"sequence": bid_row["sequence"], "side": "BUY", "price": "1800", "remaining": 100,
                           "own": False, "trader_label": bid_row["trader_label"]}
        assert bid_row["trader_label"] != sell_row["trader_label"]
        assert seller.delete(f"/api/paper/orders/{bid['order_id']}", headers=seller_headers).status_code == 404
        matched = place(seller, seller_headers, "SELL", 40, "1800")
        assert matched["filled"] == 40
        assert float(matched["trades"][0]["price"]) == 1800
        assert socket.receive_json() == {"type": "exchange_changed"}
        assert seller.get(path, headers=seller_headers).json()["trader_orders"][-1] == {**bid_row, "remaining": 60}

    restarted = TestClient(backend(), base_url=ORIGIN, cookies={COOKIE: buyer.cookies.get(COOKIE)})
    state = restarted.get(path, headers=buyer_headers).json()
    assert state["trader_orders"][-1] == {**bid_row, "remaining": 60, "own": True}
    assert restarted.get("/api/account/portfolio", headers=buyer_headers).json()["holdings"][0]["quantity"] == 40
    assert restarted.delete(f"/api/paper/orders/{bid['order_id']}", headers=buyer_headers).is_success
    assert not any(row["side"] == "BUY" for row in restarted.get(path, headers=buyer_headers).json()["trader_orders"])


def test_shared_offer_executes_before_virtual_depth_and_closes_for_both_traders(backend, monkeypatch):
    from datetime import datetime, timezone
    from stock_engine.companies import COMPANIES
    from stock_engine.market_data import MarketQuotes

    symbol = "QA" + uuid4().hex[:12].upper()
    monkeypatch.setitem(COMPANIES, symbol, COMPANIES["TCS"])
    monkeypatch.setattr(MarketQuotes, "lookup", lambda *args, **kwargs: {
        "price": 100, "as_of": datetime.now(timezone.utc).isoformat(), "source": "Test fixture",
    })
    app = backend()
    seller = TestClient(app, base_url=ORIGIN)
    buyer = TestClient(app, base_url=ORIGIN)
    seller_headers = {"X-Session-ID": register(seller)["workspace_id"]}
    buyer_headers = {"X-Session-ID": register(buyer)["workspace_id"]}
    book = f"/api/paper?symbol={symbol}"
    orders = "/api/paper/orders"

    def place(client, headers, side, quantity, price, **options):
        return client.post(orders, headers={**headers, "Idempotency-Key": uuid4().hex}, json={
            "order_id": uuid4().hex, "symbol": symbol, "side": side, "quantity": quantity,
            "price": price, "confirmed": True, **options,
        })

    assert seller.post(f"/api/paper/liquidity/{symbol}", headers=seller_headers).is_success
    assert place(seller, seller_headers, "BUY", 10, "101").json()["filled"] == 10
    offer = place(seller, seller_headers, "SELL", 10, "105").json()
    assert offer["remaining"] == 10
    public_offer, = buyer.get(book, headers=buyer_headers).json()["trader_orders"]
    assert not public_offer["own"]
    assert "order_id" not in public_offer and "owner" not in public_offer

    partial = place(buyer, buyer_headers, "BUY", 4, "105").json()
    assert partial["filled"] == 4
    assert partial["trades"][0]["sell_order_id"] == offer["order_id"]
    for client, headers in ((buyer, buyer_headers), (seller, seller_headers)):
        row, = client.get(book, headers=headers).json()["trader_orders"]
        assert row["remaining"] == 6
        assert row["trader_label"] == public_offer["trader_label"]
    assert seller.get("/api/paper/order-history?status=pending", headers=seller_headers).json()["orders"][0]["status"] == "partially_filled"

    take = {"take_sequence": public_offer["sequence"]}
    assert place(buyer, buyer_headers, "BUY", 7, "105", **take).status_code == 409
    assert place(seller, seller_headers, "BUY", 6, "105", **take).status_code == 400
    completed = place(buyer, buyer_headers, "BUY", 6, "105", **take).json()
    assert completed["filled"] == 6 and completed["remaining"] == 0
    assert completed["trades"][0]["sell_order_id"] == offer["order_id"]
    assert place(buyer, buyer_headers, "BUY", 1, "105", **take).status_code == 409

    restarted_buyer = TestClient(backend(), base_url=ORIGIN, cookies={COOKIE: buyer.cookies.get(COOKIE)})
    for client, headers in ((restarted_buyer, buyer_headers), (seller, seller_headers)):
        assert client.get(book, headers=headers).json()["trader_orders"] == []
        assert client.get("/api/paper/order-history?status=pending", headers=headers).json()["orders"] == []
        executions = client.get(book, headers=headers).json()["trades"]
        assert [row["quantity"] for row in executions if row["sell_order_id"] == offer["order_id"]] == [4, 6]
    ledger = seller.get("/api/paper/order-history?status=completed", headers=seller_headers).json()["orders"]
    assert ledger[0]["order_id"] == offer["order_id"] and ledger[0]["filled_quantity"] == 10
    assert restarted_buyer.get("/api/account/portfolio", headers=buyer_headers).json()["holdings"][0]["quantity"] == 10
    assert seller.get("/api/account/portfolio", headers=seller_headers).json()["holdings"] == []


def test_funded_wallet_commits_reserves_fills_and_credits_once(backend, monkeypatch):
    from datetime import datetime, timezone
    from stock_engine.market_data import MarketQuotes

    monkeypatch.setattr(MarketQuotes, "lookup", lambda self, symbol, market, **kwargs: {
        "price": 100, "as_of": datetime.now(timezone.utc).isoformat(), "source": "Test fixture",
    })
    app = backend()
    buyer = TestClient(app, base_url=ORIGIN)
    trader = register(buyer)
    base = {"X-Session-ID": trader["workspace_id"]}
    order = {"order_id": "buy", "symbol": "RELIANCE", "side": "BUY", "quantity": 5, "price": "101"}
    url = "/api/paper/orders"
    headers = {**base, "Idempotency-Key": "fill-1"}
    assert buyer.post(url, headers=headers, json=order).status_code == 400
    assert buyer.post(url, headers=headers, json={**order, "side": "SELL", "confirmed": True}).status_code == 400
    assert buyer.post(url, headers=headers, json={**order, "quantity": 10_000, "confirmed": True}).status_code == 400
    seeded = buyer.post("/api/paper/liquidity/RELIANCE", headers={**base, "Idempotency-Key": "seed-1"})
    assert seeded.is_success and seeded.json()["simulated"]
    accepted = buyer.post(url, headers=headers, json={**order, "confirmed": True, "trade_type": "intraday"})
    assert accepted.is_success, accepted.text
    assert accepted.json()["filled"] == 5
    assert buyer.post(url, headers=headers, json={**order, "confirmed": True, "trade_type": "intraday"}).json() == accepted.json()

    credit_headers = {**base, "Idempotency-Key": "credit-1"}
    credit = buyer.post("/api/account/funds", headers=credit_headers, json={"amount": 1000}).json()
    assert buyer.post("/api/account/funds", headers=credit_headers, json={"amount": 1000}).json() == credit
    resting = buyer.post(url, headers={**base, "Idempotency-Key": "reserve-1"},
                         json={**order, "order_id": "reserve", "quantity": 3, "price": "80", "confirmed": True}).json()
    assert resting["remaining"] == 3

    restarted = TestClient(backend(), base_url=ORIGIN, cookies={COOKIE: buyer.cookies.get(COOKIE)})
    wallet = restarted.get("/api/account/portfolio", headers=base).json()
    assert wallet["cash"] == "1000499.25"
    assert wallet["reserved"] == "240.00"
    assert wallet["available_cash"] == "1000259.25"
    assert wallet["holdings"][0]["quantity"] == 5
    assert wallet["holdings"][0]["available_quantity"] == 5
    assert restarted.get("/api/account/notifications", headers=base).json()["unread"] == 1
    assert restarted.post("/api/account/notifications/read", headers=base).is_success
    assert restarted.get("/api/account/notifications", headers=base).json()["unread"] == 0
    withdrawal = "/api/account/funds/withdraw"
    withdraw_headers = {**base, "Idempotency-Key": "withdraw-1"}
    assert restarted.post(withdrawal, headers=withdraw_headers, json={"amount": "1000259.26"}).status_code == 409
    entry = restarted.post(withdrawal, headers=withdraw_headers, json={"amount": "125.25"})
    assert entry.is_success, entry.text
    assert restarted.post(withdrawal, headers=withdraw_headers, json={"amount": "125.25"}).json() == entry.json()
    wallet = restarted.get("/api/account/portfolio", headers=base).json()
    assert wallet["available_cash"] == "1000134.00"
    assert wallet["withdrawn"] == "125.25"
    assert wallet["contributed"] == "1001000.00"

    sell = {**order, "side": "SELL", "price": "80", "quantity": 2, "confirmed": True, "trade_type": "long_term"}
    assert restarted.post(url, headers={**base, "Idempotency-Key": "sell-1"}, json=sell).status_code == 400
    invalid = {**sell, "cancel_buy_ids": [resting["order_id"]], "quantity": 6}
    assert restarted.post(url, headers={**base, "Idempotency-Key": "sell-2"}, json=invalid).status_code == 400
    assert restarted.get("/api/paper/order-history?status=pending", headers=base).json()["orders"][0]["order_id"] == resting["order_id"]
    clean_sell = {**sell, "cancel_buy_ids": [resting["order_id"]]}
    response = restarted.post(url, headers={**base, "Idempotency-Key": "sell-3"}, json=clean_sell)
    assert response.is_success, response.text
    assert response.json()["filled"] == 2
    assert restarted.get("/api/account/portfolio", headers=base).json()["reserved"] == "0.00"
    completed = restarted.get("/api/paper/order-history?status=completed", headers=base).json()["orders"]
    assert [row["trade_type"] for row in completed] == ["long_term", "intraday"]
    closed = restarted.get("/api/paper/order-history?status=closed", headers=base).json()["orders"]
    assert [(row["order_id"], row["status"]) for row in closed] == [(resting["order_id"], "cancelled")]


def test_market_follow_keeps_resting_orders_and_discards_older_quotes(backend, monkeypatch):
    from datetime import datetime, timedelta, timezone
    from stock_engine.market_data import MarketQuotes

    observed_at = datetime.now(timezone.utc) - timedelta(seconds=1)
    snapshot = {"price": 100, "as_of": observed_at.isoformat(), "source": "Test provider"}
    monkeypatch.setattr(MarketQuotes, "lookup", lambda *args, **kwargs: snapshot.copy())
    client = TestClient(backend(), base_url=ORIGIN)
    headers = {"X-Session-ID": register(client)["workspace_id"]}
    endpoint = "/api/paper/liquidity/TCS?follow=true"
    book = "/api/paper?symbol=TCS"
    assert client.post(endpoint, headers=headers).json()["updated"] is True
    first = client.get(book, headers=headers).json()
    assert client.post(endpoint, headers=headers).json()["updated"] is False
    assert client.get(book, headers=headers).json()["revision"] == first["revision"]
    result = client.post("/api/paper/orders", headers={**headers, "Idempotency-Key": "follow-resting"}, json={
        "order_id": "resting", "symbol": "TCS", "side": "BUY", "quantity": 2, "price": "75", "confirmed": True,
    })
    assert result.is_success, result.text
    assert result.json()["remaining"] == 2
    order_id = result.json()["order_id"]
    snapshot.update(price=110, as_of=(observed_at + timedelta(milliseconds=1)).isoformat())
    assert client.post(endpoint, headers=headers).json()["updated"] is True
    second = client.get(book, headers=headers).json()
    assert float(second["book"]["asks"][0]["price"]) == 110.16
    resting = next(order for order in second["orders"] if order["order_id"] == order_id)
    assert float(resting["price"]) == 75
    assert resting["remaining"] == 2
    assert any(float(bid["price"]) == 75 and bid["quantity"] >= 2 for bid in second["book"]["bids"])
    snapshot.update(price=90, as_of=observed_at.isoformat())
    assert client.post(endpoint, headers=headers).json()["updated"] is False
    assert client.get(book, headers=headers).json()["revision"] == second["revision"]
    assert client.delete(f"/api/paper/orders/{order_id}", headers=headers).is_success


def test_crypto_orders_share_virtual_cash_and_transfer_lots(backend, monkeypatch):
    from datetime import datetime, timezone
    from stock_engine.crypto_market import CryptoMarket

    symbol = "CRYPTO-BTC"
    stamp = datetime.now(timezone.utc).isoformat()
    monkeypatch.setattr(CryptoMarket, "paper_quote", lambda self, selected: {
        "symbol": selected, "price": 5000, "kind": "intraday", "as_of": stamp,
        "source": "Fixed Kraken and FX test data", "simulation_supported": True,
    })
    app = backend()
    seller, buyer = (TestClient(app, base_url=ORIGIN) for _ in range(2))
    seller_headers = {"X-Session-ID": register(seller)["workspace_id"]}
    buyer_headers = {"X-Session-ID": register(buyer)["workspace_id"]}
    orders = "/api/paper/orders"
    portfolio = "/api/account/portfolio"

    def place(client, headers, side, quantity, price, **options):
        return client.post(orders, headers={**headers, "Idempotency-Key": uuid4().hex}, json={
            "order_id": uuid4().hex, "symbol": symbol, "side": side, "quantity": quantity,
            "price": price, "confirmed": True, **options,
        })

    assert seller.get(f"/api/quote/{symbol}", headers=seller_headers).json()["price"] == 5000
    assert seller.post(f"/api/paper/liquidity/{symbol}", headers=seller_headers).is_success
    assert place(seller, seller_headers, "BUY", 8, "5007.50").json()["filled"] == 8
    assert place(seller, seller_headers, "SELL", 9, "5050").status_code == 400
    offer = place(seller, seller_headers, "SELL", 8, "5050").json()
    assert offer["remaining"] == 8
    book = f"/api/paper?symbol={symbol}"
    row, = buyer.get(book, headers=buyer_headers).json()["trader_orders"]
    result = place(buyer, buyer_headers, "BUY", 3, "5050", take_sequence=row["sequence"]).json()
    assert result["filled"] == 3 and result["trades"][0]["sell_order_id"] == offer["order_id"]
    assert buyer.get(book, headers=buyer_headers).json()["trader_orders"][0]["remaining"] == 5
    seller_wallet = seller.get(portfolio, headers=seller_headers).json()
    buyer_wallet = buyer.get(portfolio, headers=buyer_headers).json()
    assert seller_wallet["cash"] == "975090.00"
    assert seller_wallet["holdings"][0]["quantity"] == 5
    assert seller_wallet["holdings"][0]["available_quantity"] == 0
    assert buyer_wallet["cash"] == "984850.00"
    assert buyer_wallet["holdings"][0]["quantity"] == 3
    assert buyer_wallet["holdings"][0]["lot_size"] == "0.001"
    assert seller.delete(f"{orders}/{offer['order_id']}", headers=seller_headers).is_success


def test_native_sign_in_shares_profile_and_rejects_browser_token_requests(backend):
    app = backend()
    browser = TestClient(app, base_url=ORIGIN)
    native = TestClient(app, base_url=ORIGIN)
    trader = register(browser)
    credentials = {"username": trader["username"], "password": PASSWORD}
    endpoint = "/api/auth/device/login"
    assert native.post(endpoint, headers={"Origin": ORIGIN}, json=credentials).status_code == 403
    token = native.post(endpoint, json=credentials).json()["token"]
    headers = {"Authorization": f"Bearer {token}", "X-Session-ID": trader["workspace_id"]}
    assert native.get("/api/auth/status", headers=headers).json()["trader"]["workspace_id"] == trader["workspace_id"]
    profile = {"revision": 0, "name": "Test Trader", "watchlists": [{"name": "Favorites", "symbols": ["TCS"]}]}
    saved = native.put("/api/account/profile", headers=headers, json=profile)
    assert saved.is_success, saved.text
    assert browser.get("/api/account/profile", headers={"X-Session-ID": trader["workspace_id"]}).json() == saved.json()
    assert native.put("/api/account/profile", headers=headers, json=profile).status_code == 409
    assert native.post("/api/auth/logout", headers=headers).is_success
    assert native.get("/api/account/profile", headers=headers).status_code == 401
