"""
T-Bank (Tinkoff) payment integration scaffold.

API key is not yet configured. Once available, set TBANK_TERMINAL_KEY
and TBANK_SECRET_KEY in the .env file to activate payment flows.

T-Bank API docs: https://www.tbank.ru/kassa/dev/payments/
"""
import hashlib
import hmac
import logging
from typing import Any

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


def build_init_payload(
    order_id: str,
    amount_rub: float,
    description: str,
    customer_email: str,
    redirect_url: str,
    webhook_url: str,
) -> dict[str, Any]:
    """
    Build the Init request payload for T-Bank Acquiring API.

    Amount is in kopecks (amount_rub * 100).
    Returns a dict ready to POST to {_TBANK_API_URL}/Init.

    Not yet active — requires TBANK_TERMINAL_KEY in settings.
    """
    if not _is_configured():
        logger.warning("T-Bank payment is not configured. Returning empty payload.")
        return {}

    terminal_key: str = settings.tbank_terminal_key  # type: ignore[attr-defined]
    secret_key: str = settings.tbank_secret_key  # type: ignore[attr-defined]

    amount_kopecks = int(amount_rub * 100)
    payload: dict[str, Any] = {
        "TerminalKey": terminal_key,
        "Amount": amount_kopecks,
        "OrderId": order_id,
        "Description": description,
        "SuccessURL": redirect_url + "?result=ok",
        "FailURL": redirect_url + "?result=fail",
        "NotificationURL": webhook_url,
        "DATA": {"Email": customer_email},
    }
    payload["Token"] = _build_token(
        {k: v for k, v in payload.items() if not isinstance(v, dict)},
        secret_key,
    )
    return payload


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
    # T-Bank spec: signature excludes nested objects/arrays (DATA, Receipt, etc.).
    flat = {k: v for k, v in params.items() if not isinstance(v, (dict, list))}
    expected_token = _build_token(flat, secret_key)
    return hmac.compare_digest(received_token, expected_token)
