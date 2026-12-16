import hmac
import io
import json
import smtplib
from unittest.mock import MagicMock

import pytest

from stock_engine import signup_verification
from stock_engine.signup_verification import BrevoEmail, DeliveryUnavailable, signup_email_from_environment


@pytest.fixture
def relay(monkeypatch):
    monkeypatch.setenv("BREVO_SMTP_LOGIN", "test-relay")
    monkeypatch.setenv("BREVO_SMTP_KEY", "test-key")
    monkeypatch.setenv("BREVO_SENDER_EMAIL", "sender@example.com")
    monkeypatch.setattr(signup_verification, "normalize_email", lambda address: address.lower())
    connection = MagicMock()
    connect = MagicMock(return_value=connection)
    monkeypatch.setattr(smtplib, "SMTP", connect)
    return BrevoEmail.from_environment(), connect, connection


def test_signup_relay_uses_tls_before_authentication_and_sends_the_code(relay):
    provider, connect, connection = relay
    connection.__exit__.side_effect = smtplib.SMTPResponseException(421, b"disconnected after send")

    provider.send_code("recipient@example.com", "012345")

    connect.assert_called_once_with("smtp-relay.brevo.com", 2525, timeout=7)
    transport = connection.__enter__.return_value
    assert [call[0] for call in transport.method_calls] == [
        "starttls", "ehlo_or_helo_if_needed", "auth", "send_message"
    ]
    assert (transport.user, transport.password) == ("test-relay", "test-key")
    transport.auth.assert_called_once_with("LOGIN", transport.auth_login, initial_response_ok=False)
    args, envelope = transport.send_message.call_args
    assert envelope == {"from_addr": "sender@example.com", "to_addrs": ["recipient@example.com"]}
    assert args[0]["Subject"] == "Verify your TradeVelocity email"
    assert "Your TradeVelocity signup code is 012345." in args[0].get_content()


def test_signup_relay_rejection_does_not_log_sensitive_details(relay, caplog):
    provider, _, connection = relay
    transport = connection.__enter__.return_value
    transport.auth.side_effect = smtplib.SMTPAuthenticationError(535, b"private relay details")

    with pytest.raises(DeliveryUnavailable):
        provider.send_code("recipient@example.com", "012345")

    transport.send_message.assert_not_called()
    assert "status=535" in caplog.text
    assert "private relay details" not in caplog.text


@pytest.fixture
def apps_script(monkeypatch):
    key = "ab" * 32
    url = "https://script.google.com/macros/s/test_deployment/exec"
    monkeypatch.setenv("APPS_SCRIPT_EMAIL_URL", url)
    monkeypatch.setenv("APPS_SCRIPT_EMAIL_KEY", key)
    monkeypatch.setenv("BREVO_API_KEY", "brevo-test-key")
    return signup_email_from_environment(), key, url


def test_apps_script_signs_the_signup_code(apps_script, monkeypatch):
    provider, key, url = apps_script

    def accepted(request, timeout):
        assert request.full_url == url
        assert request.get_method() == "POST"
        body = json.loads(request.data)
        payload = json.loads(body["payload"])
        assert body["signature"] == hmac.digest(key.encode(), body["payload"].encode(), "sha256").hex()
        assert payload["email"] == "recipient@example.com"
        assert payload["code"] == "012345"
        assert len(payload["nonce"]) == 32
        assert isinstance(payload["sent_at"], int)
        return io.BytesIO(b'{"ok":true}')

    monkeypatch.setattr(signup_verification, "urlopen", accepted)

    provider.send_code("recipient@example.com", "012345")


def test_apps_script_rejects_application_errors_even_with_http_success(apps_script, monkeypatch, caplog):
    provider, _, _ = apps_script
    monkeypatch.setattr(signup_verification, "urlopen", lambda *args, **kwargs: io.BytesIO(
        b'{"ok":false,"error":"quota","detail":"private provider details"}'
    ))

    with pytest.raises(DeliveryUnavailable):
        provider.send_code("recipient@example.com", "012345")

    assert "quota" in caplog.text
    assert "private provider details" not in caplog.text
