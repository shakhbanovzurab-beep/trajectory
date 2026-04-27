"""T-Bank signature: booleans must be lowercase, nested objects excluded.

A real webhook from T-Bank carries ``Success: true`` (boolean) and often a
nested ``DATA`` object. If either is mishandled, verification fails and the
paid user never gets their subscription activated.
"""

from __future__ import annotations

import hashlib

import pytest

from app.services import payment_service


@pytest.fixture(autouse=True)
def _configure(monkeypatch):
    monkeypatch.setattr(payment_service.settings, "tbank_terminal_key", "TERM", raising=False)
    monkeypatch.setattr(payment_service.settings, "tbank_secret_key", "SECRET", raising=False)


def _tbank_reference_token(params: dict, secret: str) -> str:
    """Reference signing algorithm exactly per T-Bank spec."""
    def _fmt(v):
        if isinstance(v, bool):
            return "true" if v else "false"
        return str(v)

    flat = {k: v for k, v in params.items() if not isinstance(v, (dict, list))}
    flat["Password"] = secret
    joined = "".join(_fmt(flat[k]) for k in sorted(flat))
    return hashlib.sha256(joined.encode()).hexdigest()


def test_verify_notification_accepts_boolean_success():
    webhook = {
        "TerminalKey": "TERM",
        "OrderId": "ord-1",
        "Success": True,
        "Status": "CONFIRMED",
        "PaymentId": "pid-1",
        "Amount": 99000,
    }
    webhook["Token"] = _tbank_reference_token(webhook, "SECRET")
    assert payment_service.verify_notification(webhook) is True


def test_verify_notification_ignores_nested_data_block():
    webhook = {
        "TerminalKey": "TERM",
        "OrderId": "ord-2",
        "Success": True,
        "Status": "CONFIRMED",
        "Amount": 99000,
        "DATA": {"Email": "u@example.com"},
    }
    webhook["Token"] = _tbank_reference_token(webhook, "SECRET")
    assert payment_service.verify_notification(webhook) is True


def test_verify_notification_rejects_tampered_payload():
    webhook = {
        "TerminalKey": "TERM",
        "OrderId": "ord-3",
        "Success": True,
        "Status": "CONFIRMED",
        "Amount": 99000,
    }
    webhook["Token"] = _tbank_reference_token(webhook, "SECRET")
    webhook["Amount"] = 1
    assert payment_service.verify_notification(webhook) is False
