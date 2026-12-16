"""Email verification for hosted account registration."""

from email.message import EmailMessage
from email.utils import formatdate, make_msgid
from hashlib import sha256
import hmac
import json
import logging
import os
import re
import secrets
import smtplib
import ssl
import time
from urllib.error import HTTPError, URLError
from urllib.request import Request, urlopen


VERIFICATION_SECONDS = 600
MAX_CHECKS = 5
SIGNUP_SUBJECT = "Verify your TradeVelocity email"
LOG = logging.getLogger(__name__)

SCHEMA = (
    """CREATE TABLE IF NOT EXISTS signup_verifications (
        token_digest TEXT PRIMARY KEY,
        username TEXT NOT NULL,
        email TEXT NOT NULL,
        phone TEXT NOT NULL,
        email_sid TEXT NOT NULL,
        sms_sid TEXT NOT NULL,
        email_verified BOOLEAN NOT NULL DEFAULT FALSE,
        sms_verified BOOLEAN NOT NULL DEFAULT FALSE,
        attempts INTEGER NOT NULL DEFAULT 0,
        expires_at TIMESTAMPTZ NOT NULL
    )""",
    "CREATE INDEX IF NOT EXISTS signup_verifications_expiration ON signup_verifications (expires_at)",
    """CREATE TABLE IF NOT EXISTS trader_verified_contacts (
        username TEXT PRIMARY KEY REFERENCES trader_accounts(username) ON DELETE CASCADE,
        email TEXT NOT NULL UNIQUE,
        phone TEXT NOT NULL UNIQUE,
        verified_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )""",
)


class DeliveryUnavailable(Exception):
    pass


class VerificationRequired(Exception):
    pass


def normalize_email(email: str) -> str:
    from email_validator import EmailNotValidError, validate_email

    try:
        address = validate_email(email.strip(), check_deliverability=False, allow_smtputf8=False)
    except EmailNotValidError:
        raise ValueError("Enter a valid email address") from None
    return address.ascii_email.lower()


def digest(value: str) -> str:
    return sha256(value.encode()).hexdigest()


def signup_message(code: str) -> str:
    return (f"Your TradeVelocity signup code is {code}. It expires in 10 minutes.\n\n"
            "If you did not request a TradeVelocity account, you can ignore this email.")


class BrevoSMTP:
    def __init__(self, login: str, key: str, sender: str):
        if not login or not key or not sender:
            raise ValueError("Set the Brevo SMTP login, key, and verified sender before enabling signup verification")
        self.login = login
        self.key = key
        self.sender = normalize_email(sender)

    def send_code(self, email: str, code: str):
        message = EmailMessage()
        message["From"] = f"TradeVelocity <{self.sender}>"
        message["To"] = email
        message["Subject"] = SIGNUP_SUBJECT
        message["Date"] = formatdate(usegmt=True)
        message["Message-ID"] = make_msgid(domain=self.sender.rsplit("@", 1)[1])
        message.set_content(signup_message(code))
        accepted = False
        try:
            with smtplib.SMTP("smtp-relay.brevo.com", 2525, timeout=7) as transport:
                transport.starttls(context=ssl.create_default_context())
                transport.ehlo_or_helo_if_needed()
                # Negotiate LOGIN explicitly and keep the authenticated SMTP session.
                transport.user = self.login
                transport.password = self.key
                transport.auth("LOGIN", transport.auth_login, initial_response_ok=False)
                transport.send_message(message, from_addr=self.sender, to_addrs=[email])
                accepted = True
        except (OSError, smtplib.SMTPException) as exc:
            # A failed QUIT must not invalidate a code already accepted by Brevo.
            if not accepted:
                status, reason = "unavailable", "unclassified"
                if isinstance(exc, smtplib.SMTPResponseException):
                    status = exc.smtp_code
                    response = exc.smtp_error.lower()
                    reason = next((label for phrase, label in (
                        (b"authenticate first", "authentication required"),
                        (b"not yet activated", "account activation required"),
                        (b"currently disabled", "sending disabled"),
                        (b"unauthorized ip", "unauthorized IP"),
                        (b"sender", "sender rejected"),
                        (b"permission denied", "permission denied"),
                        (b"credit", "email credits"),
                    ) if phrase in response), reason)
                LOG.warning("Brevo SMTP signup delivery failed (%s, status=%s, %s)",
                            type(exc).__name__, status, reason)
                raise DeliveryUnavailable from None


class BrevoEmail:
    def __init__(self, api_key: str, sender: str):
        if not api_key or not sender:
            raise ValueError("Set the Brevo API key and verified sender before enabling signup verification")
        self.api_key = api_key
        self.sender = normalize_email(sender)

    @classmethod
    def from_environment(cls) -> "BrevoEmail | BrevoSMTP":
        sender = os.getenv("BREVO_SENDER_EMAIL", "").strip()
        smtp_login = os.getenv("BREVO_SMTP_LOGIN", "").strip()
        smtp_key = os.getenv("BREVO_SMTP_KEY", "").strip()
        if smtp_login or smtp_key:
            return BrevoSMTP(smtp_login, smtp_key, sender)
        return cls(os.getenv("BREVO_API_KEY", "").strip(), sender)

    def send_code(self, email: str, code: str):
        body = {
            "sender": {"name": "TradeVelocity", "email": self.sender},
            "to": [{"email": email, "removeTrackingPixel": True}],
            "subject": SIGNUP_SUBJECT,
            "textContent": signup_message(code),
        }
        request = Request("https://api.brevo.com/v3/smtp/email", data=json.dumps(body).encode(), headers={
            "api-key": self.api_key,
            "Content-Type": "application/json",
            "Accept": "application/json",
        })
        try:
            with urlopen(request, timeout=5) as response:
                payload = json.load(response)
        except HTTPError as exc:
            try:
                response = json.loads(exc.read(2048))
                code = response.get("code") if isinstance(response, dict) else None
                message = str(response.get("message", "")).lower() if isinstance(response, dict) else ""
            except (OSError, ValueError):
                code = None
                message = ""
            # Provider messages may contain sender or recipient details.
            safe_codes = {"unauthorized", "forbidden", "permission_denied", "invalid_parameter",
                          "document_not_found", "not_enough_credits", "out_of_range",
                          "duplicate_parameter", "method_not_allowed", "bad_request"}
            resource = re.search(r"""\baccess denied for resource ["']([a-z0-9_ -]{1,40})["']""", message)
            reason = next((topic for topic in ("ip address", "suspended", "sender", "credits", "permission", "api key",
                                               "blocked", "not activated", "only send", "disabled", "authentication")
                           if topic in message), "unclassified")
            LOG.warning("Brevo rejected signup delivery (HTTP %s, %s, %s, resource=%s)", exc.code,
                        code if isinstance(code, str) and code in safe_codes else "unknown code", reason,
                        resource[1] if resource else "unspecified")
            raise DeliveryUnavailable from None
        except (URLError, TimeoutError, ValueError) as exc:
            LOG.warning("Brevo signup delivery failed (%s)", type(exc).__name__)
            raise DeliveryUnavailable from None
        if not isinstance(payload, dict) or not payload.get("messageId"):
            LOG.warning("Brevo signup response lacked a message ID")
            raise DeliveryUnavailable


class AppsScriptEmail:
    def __init__(self, url: str, signing_key: str):
        if not re.fullmatch(r"https://script\.google\.com/macros/s/[A-Za-z0-9_-]+/exec", url):
            raise ValueError("Set APPS_SCRIPT_EMAIL_URL to the HTTPS web app deployment URL")
        if not re.fullmatch(r"[0-9a-fA-F]{64}", signing_key):
            raise ValueError("Set APPS_SCRIPT_EMAIL_KEY to a random 64-character hexadecimal string")
        self.url = url
        self.signing_key = signing_key.encode()

    def send_code(self, email: str, code: str):
        payload = json.dumps({
            "email": email, "code": code, "sent_at": int(time.time()), "nonce": secrets.token_hex(16),
        }, separators=(",", ":"))
        signature = hmac.new(self.signing_key, payload.encode(), sha256).hexdigest()
        request = Request(self.url, data=json.dumps({"payload": payload, "signature": signature}).encode(), headers={
            "Content-Type": "application/json",
            "Accept": "application/json",
        })
        try:
            with urlopen(request, timeout=12) as response:
                reply = json.loads(response.read(2048))
        except HTTPError as exc:
            LOG.warning("Apps Script rejected signup delivery (HTTP %s)", exc.code)
            raise DeliveryUnavailable from None
        except (OSError, ValueError) as exc:
            LOG.warning("Apps Script signup delivery failed (%s)", type(exc).__name__)
            raise DeliveryUnavailable from None
        if not isinstance(reply, dict) or reply.get("ok") is not True:
            error = reply.get("error") if isinstance(reply, dict) else None
            if error not in ("unauthorized", "expired", "invalid", "busy", "duplicate", "quota", "send_failed"):
                error = "unexpected_response"
            LOG.warning("Apps Script rejected signup delivery (%s)", error)
            raise DeliveryUnavailable


def signup_email_from_environment() -> BrevoEmail | BrevoSMTP | AppsScriptEmail:
    apps_script_url = os.getenv("APPS_SCRIPT_EMAIL_URL", "").strip()
    apps_script_key = os.getenv("APPS_SCRIPT_EMAIL_KEY", "").strip()
    if apps_script_url or apps_script_key:
        return AppsScriptEmail(apps_script_url, apps_script_key)
    return BrevoEmail.from_environment()


class SignupVerification:
    def __init__(self, store, provider: BrevoEmail | BrevoSMTP | AppsScriptEmail, signing_key: bytes):
        if len(signing_key) < 32:
            raise ValueError("Set TRADEVELOCITY_SIGNUP_OTP_SECRET to a random secret of at least 32 bytes")
        self.store = store
        self.provider = provider
        self.signing_key = signing_key

    def code_digest(self, token: str, code: str) -> str:
        return hmac.new(self.signing_key, f"{token}:{code}".encode(), sha256).hexdigest()

    def start(self, username: str, email: str) -> str:
        token = secrets.token_urlsafe(32)
        code = f"{secrets.randbelow(1_000_000):06d}"
        with self.store.connect() as connection:
            connection.execute("DELETE FROM signup_verifications WHERE expires_at <= now()")
            connection.execute("""
                INSERT INTO signup_verifications (token_digest, username, email, email_code_digest, expires_at)
                VALUES (%s, %s, %s, %s, now() + %s * interval '1 second')
            """, (digest(token), username, email, self.code_digest(token, code), VERIFICATION_SECONDS))
        try:
            self.provider.send_code(email, code)
        except DeliveryUnavailable:
            with self.store.connect() as connection:
                connection.execute("DELETE FROM signup_verifications WHERE token_digest = %s", (digest(token),))
            raise
        with self.store.connect() as connection:
            connection.execute("""
                DELETE FROM signup_verifications WHERE username = %s AND email = %s
                    AND token_digest <> %s
                    AND expires_at <= (SELECT expires_at FROM signup_verifications WHERE token_digest = %s)
            """, (username, email, digest(token), digest(token)))
        return token

    def verify(self, username: str, token: str, email_code: str):
        with self.store.connect() as connection:
            row = connection.execute("""
                SELECT email_code_digest, attempts
                FROM signup_verifications WHERE token_digest = %s AND username = %s AND expires_at > now()
                FOR UPDATE
            """, (digest(token), username)).fetchone()
            if not row or not row[0]:
                raise VerificationRequired("Request a new email code and try again")
            expected_digest, attempts = row
            if attempts >= MAX_CHECKS:
                raise VerificationRequired("Too many attempts. Request a new email code")
            valid = hmac.compare_digest(expected_digest, self.code_digest(token, email_code))
            connection.execute("""
                UPDATE signup_verifications SET email_verified = email_verified OR %s,
                    attempts = attempts + 1 WHERE token_digest = %s
            """, (valid, digest(token)))
        if not valid:
            raise VerificationRequired("Check your email code and try again")

    @staticmethod
    def consume(connection, username: str, token: str):
        contact = connection.execute("""
            DELETE FROM signup_verifications
            WHERE token_digest = %s AND username = %s AND email_verified
                AND email_code_digest IS NOT NULL AND expires_at > now()
            RETURNING email
        """, (digest(token), username)).fetchone()
        if not contact:
            raise VerificationRequired("Request a new email code and try again")
        return contact[0]
