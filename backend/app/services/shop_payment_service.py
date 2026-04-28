"""Shop payment service: T-Bank integration for order payments."""

from __future__ import annotations

import logging

import httpx
from sqlalchemy.ext.asyncio import AsyncSession

from app.services.cache_service import cache_get, cache_set
from app.services.payment_service import (
    build_init_payload,
    get_api_url,
    is_configured,
    verify_notification,
)
from app.services.shop_order_service import mark_order_paid

logger = logging.getLogger(__name__)

_ORDER_TTL = 86_400
_REDIRECT_URL = "https://trajectory.tech/shop/payment/result"
_WEBHOOK_URL = "https://trajectory.tech/api/shop/webhook/payment"


async def initiate_order_payment(
    db: AsyncSession,
    user_id: str,
    order_id: str,
    total_kopecks: int,
    email: str,
    order_number: str,
) -> dict:
    """Initiate T-Bank payment for a shop order."""
    if not is_configured():
        return {"error": "Касса пока не подключена"}

    amount_rub = total_kopecks / 100.0
    payload = build_init_payload(
        order_id=f"shop-{order_id}",
        amount_rub=amount_rub,
        description=f"Trajectory Shop — заказ {order_number}",
        customer_email=email,
        redirect_url=_REDIRECT_URL,
        webhook_url=_WEBHOOK_URL,
    )
    data = await _call_tbank_init(payload)
    if not data.get("Success"):
        return {"error": data.get("Message", "Payment init failed")}

    await cache_set(
        f"shop_order:{order_id}",
        {"user_id": user_id, "order_id": order_id},
        _ORDER_TTL,
    )
    return {"payment_url": data["PaymentURL"], "order_id": order_id}


async def _call_tbank_init(payload: dict) -> dict:
    url = f"{get_api_url()}/Init"
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.post(url, json=payload)
    try:
        return resp.json()
    except Exception:
        logger.error("T-Bank non-JSON: %s %s", resp.status_code, resp.text[:200])
        return {"Success": False, "Message": f"T-Bank error {resp.status_code}"}


async def handle_shop_webhook(
    db: AsyncSession, params: dict
) -> str:
    """Process T-Bank webhook for shop orders."""
    if not verify_notification(dict(params)):
        return "INVALID"

    if params.get("Status") != "CONFIRMED":
        return "OK"

    tbank_order_id = params.get("OrderId", "")
    if not tbank_order_id.startswith("shop-"):
        return "OK"

    order_id = tbank_order_id.removeprefix("shop-")
    order_data = await cache_get(f"shop_order:{order_id}")
    if not order_data:
        logger.warning("Unknown shop order in webhook: %s", order_id)
        return "OK"

    payment_id = str(params.get("PaymentId", ""))
    await mark_order_paid(db, order_id, payment_id)
    logger.info("Shop order paid: %s (payment=%s)", order_id, payment_id)
    return "OK"
