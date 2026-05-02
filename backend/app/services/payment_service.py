"""
T-Bank (Tinkoff) payment integration: single-stage subscriptions and two-stage
(hold + capture) escrow for side-jobs.

API key is not yet configured. Once available, set TBANK_TERMINAL_KEY and
TBANK_SECRET_KEY in the .env file to activate payment flows.

T-Bank API docs: https://www.tbank.ru/kassa/dev/payments/
"""

from __future__ import annotations

import hashlib
import hmac
import logging
from typing import Any

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

_TBANK_API_URL = "https://securepay.tinkoff.ru/v2"


def get_api_url() -> str:
    return _TBANK_API_URL


def _is_configured() -> bool:
    return bool(settings.tbank_terminal_key and settings.tbank_secret_key)


def is_configured() -> bool:
    """Public check — use this in API layer."""
    return _is_configured()


def _fmt_value(v: Any) -> str:
    # T-Bank signs booleans as lowercase "true"/"false"; Python's str(True) → "True".
    if isinstance(v, bool):
        return "true" if v else "false"
    return str(v)


def _build_token(params: dict[str, Any], secret: str) -> str:
    """Generate request signature per T-Bank spec."""
    combined = {**params, "Password": secret}
    sorted_vals = "".join(_fmt_value(combined[k]) for k in sorted(combined))
    return hashlib.sha256(sorted_vals.encode()).hexdigest()


def _signed(payload: dict[str, Any]) -> dict[str, Any]:
    secret_key: str = settings.tbank_secret_key  # type: ignore[attr-defined]
    flat = {k: v for k, v in payload.items() if not isinstance(v, (dict, list))}
    payload["Token"] = _build_token(flat, secret_key)
    return payload


def build_init_payload(
    order_id: str,
    amount_rub: float,
    description: str,
    customer_email: str,
    redirect_url: str,
    webhook_url: str,
    *,
    two_stage: bool = False,
) -> dict[str, Any]:
    """
    Build the Init request payload for T-Bank Acquiring API.

    Amount is in kopecks (amount_rub * 100). When `two_stage=True` the payment
    is authorised but not captured — caller must invoke `build_confirm_payload`
    later to capture it (escrow flow).
    """
    if not _is_configured():
        logger.warning("T-Bank payment is not configured. Returning empty payload.")
        return {}
    terminal_key: str = settings.tbank_terminal_key  # type: ignore[attr-defined]
    payload: dict[str, Any] = {
        "TerminalKey": terminal_key,
        "Amount": int(amount_rub * 100),
        "OrderId": order_id,
        "Description": description,
        "SuccessURL": redirect_url + "?result=ok",
        "FailURL": redirect_url + "?result=fail",
        "NotificationURL": webhook_url,
        "DATA": {"Email": customer_email},
    }
    if two_stage:
        payload["PayType"] = "O"  # authorise only — confirm later
    return _signed(payload)


def build_confirm_payload(payment_id: str, amount_rub: float | None = None) -> dict[str, Any]:
    """Capture a previously authorised two-stage payment (release hold to merchant)."""
    if not _is_configured():
        return {}
    payload: dict[str, Any] = {
        "TerminalKey": settings.tbank_terminal_key,  # type: ignore[attr-defined]
        "PaymentId": payment_id,
    }
    if amount_rub is not None:
        payload["Amount"] = int(amount_rub * 100)
    return _signed(payload)


def build_cancel_payload(payment_id: str, amount_rub: float | None = None) -> dict[str, Any]:
    """Cancel an authorised payment (return hold to payer) or refund a confirmed one."""
    if not _is_configured():
        return {}
    payload: dict[str, Any] = {
        "TerminalKey": settings.tbank_terminal_key,  # type: ignore[attr-defined]
        "PaymentId": payment_id,
    }
    if amount_rub is not None:
        payload["Amount"] = int(amount_rub * 100)
    return _signed(payload)


async def _post(endpoint: str, payload: dict[str, Any]) -> dict[str, Any]:
    if not payload:
        return {"Success": False, "Message": "T-Bank not configured"}
    url = f"{_TBANK_API_URL}/{endpoint}"
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.post(url, json=payload)
    try:
        return resp.json()
    except Exception:
        logger.error("T-Bank %s returned non-JSON: %s %s", endpoint, resp.status_code, resp.text[:200])
        return {"Success": False, "Message": f"T-Bank error {resp.status_code}"}


async def call_init(payload: dict[str, Any]) -> dict[str, Any]:
    return await _post("Init", payload)


async def call_confirm(payload: dict[str, Any]) -> dict[str, Any]:
    return await _post("Confirm", payload)


async def call_cancel(payload: dict[str, Any]) -> dict[str, Any]:
    return await _post("Cancel", payload)


def verify_notification(params: dict[str, Any]) -> bool:
    """
    Verify T-Bank webhook notification signature.

    Call this from the payment webhook endpoint to confirm the
    notification genuinely comes from T-Bank.
    """
    if not _is_configured():
        return False
    secret_key: str = settings.tbank_secret_key  # type: ignore[attr-defined]
    params = dict(params)  # defensive copy — never mutate caller's dict
    received_token = str(params.pop("Token", ""))
    flat = {k: v for k, v in params.items() if not isinstance(v, (dict, list))}
    expected_token = _build_token(flat, secret_key)
    return hmac.compare_digest(received_token, expected_token)
