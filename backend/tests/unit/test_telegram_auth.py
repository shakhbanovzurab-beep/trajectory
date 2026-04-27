"""verify_telegram_auth must reject forged or stale Telegram Login Widget data.

A bug here lets anyone log in as any Telegram user by constructing the
payload themselves.
"""

from __future__ import annotations

import hashlib
import hmac
from datetime import datetime, timezone

from app.services.auth_service import verify_telegram_auth

BOT_TOKEN = "12345:fake-bot-token"


def _sign(payload: dict) -> dict:
    """Build a correctly-signed payload, like Telegram would."""
    pairs = sorted(f"{k}={v}" for k, v in payload.items() if v is not None)
    data_str = "\n".join(pairs)
    secret = hashlib.sha256(BOT_TOKEN.encode()).digest()
    signature = hmac.new(secret, data_str.encode(), hashlib.sha256).hexdigest()
    return {**payload, "hash": signature}


def test_accepts_valid_hmac_signed_payload():
    payload = _sign({
        "id": 42,
        "first_name": "Test",
        "auth_date": int(datetime.now(timezone.utc).timestamp()),
    })
    assert verify_telegram_auth(payload, BOT_TOKEN) is True


def test_rejects_tampered_hash():
    payload = _sign({
        "id": 42, "first_name": "Test",
        "auth_date": int(datetime.now(timezone.utc).timestamp()),
    })
    payload["hash"] = "0" * 64
    assert verify_telegram_auth(payload, BOT_TOKEN) is False


def test_rejects_stale_auth_date():
    stale = int((datetime.now(timezone.utc).timestamp())) - 86400 - 60
    payload = _sign({"id": 42, "first_name": "Test", "auth_date": stale})
    assert verify_telegram_auth(payload, BOT_TOKEN) is False
