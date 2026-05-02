"""T-Bank payment endpoints: initiate subscription purchase and handle webhook."""

from __future__ import annotations

import asyncio
import logging
import uuid
from datetime import datetime, timedelta, timezone

import httpx
from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import PlainTextResponse
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.services.auth_service import get_current_user
from app.services.cache_service import cache_get, cache_set
from app.services.email_service import send_subscription_activated
from app.services.pricing_service import get_pricing
from app.services import escrow_service
from app.services.payment_service import (
    build_init_payload,
    get_api_url,
    is_configured,
    verify_notification,
)

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/payments", tags=["payments"])
_ORDER_TTL = 86_400  # 24 h

PLAN_PRICES: dict[str, float] = {
    "pro": 990.0,
    "annual": 7_900.0,
}

PLAN_DAYS: dict[str, int] = {
    "pro": 31,
    "annual": 366,
}

PLAN_DESCRIPTIONS: dict[str, str] = {
    "pro": "Trajectory Pro — ежемесячная подписка",
    "annual": "Trajectory Pro — годовая подписка",
}

_REDIRECT_URL = "https://trajectory.tech/payment/result"
_WEBHOOK_URL = "https://trajectory.tech/api/payments/webhook"


class InitPaymentRequest(BaseModel):
    plan: str


async def _call_tbank_init(payload: dict) -> dict:
    url = f"{get_api_url()}/Init"
    async with httpx.AsyncClient(timeout=15) as client:
        resp = await client.post(url, json=payload)
    try:
        return resp.json()
    except Exception:
        logger.error("T-Bank returned non-JSON: %s %s", resp.status_code, resp.text[:200])
        return {"Success": False, "Message": f"T-Bank error {resp.status_code}"}


async def _activate_subscription(db: AsyncSession, user_id: str, plan: str) -> None:
    cfg = await get_pricing(db)
    days_key = f"b2c_{plan}_days" if plan != "pro" else "b2c_pro_days"
    days = cfg.get(days_key, PLAN_DAYS.get(plan, 31))
    start = datetime.now(timezone.utc)
    pro_until = start + timedelta(days=days)
    await db.execute(
        text(
            "UPDATE users SET subscription_plan = 'pro', pro_until = :pro_until"
            " WHERE id = :id"
        ),
        {"id": user_id, "pro_until": pro_until},
    )
    await db.commit()
    row = await db.execute(
        text("SELECT email, name FROM users WHERE id = :id"), {"id": user_id}
    )
    user_row = row.fetchone()
    if user_row:
        asyncio.create_task(
            asyncio.to_thread(
                send_subscription_activated,
                user_row.email,
                user_row.name,
                plan,
                start,
                pro_until,
            )
        )


@router.get("/plans")
async def get_plans(db: AsyncSession = Depends(get_db)):
    """Public endpoint: return current B2C plan prices for the Upgrade page."""
    cfg = await get_pricing(db)
    return {
        "pro": {"price": cfg["b2c_pro_price"], "days": cfg["b2c_pro_days"]},
        "annual": {"price": cfg["b2c_annual_price"], "days": cfg["b2c_annual_days"]},
    }


@router.post("/init")
async def init_payment(
    req: InitPaymentRequest,
    current_user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    """Initiate a T-Bank payment. Returns PaymentURL to redirect the user to."""
    if req.plan not in PLAN_DESCRIPTIONS:
        raise HTTPException(status_code=400, detail="Invalid plan")
    if not is_configured():
        raise HTTPException(
            status_code=503,
            detail={"message": "Касса пока не подключена", "code": "payment_unavailable"},
        )

    cfg = await get_pricing(db)
    amount = float(cfg.get(f"b2c_{req.plan}_price", PLAN_PRICES.get(req.plan, 990)))

    order_id = str(uuid.uuid4())
    payload = build_init_payload(
        order_id=order_id,
        amount_rub=amount,
        description=PLAN_DESCRIPTIONS[req.plan],
        customer_email=current_user.email,
        redirect_url=_REDIRECT_URL,
        webhook_url=_WEBHOOK_URL,
    )

    data = await _call_tbank_init(payload)
    if not data.get("Success"):
        raise HTTPException(status_code=502, detail=data.get("Message", "Payment init failed"))

    await cache_set(
        f"order:{order_id}",
        {"user_id": current_user.id, "plan": req.plan},
        _ORDER_TTL,
    )
    return {"payment_url": data["PaymentURL"], "order_id": order_id}


async def _handle_subscription_webhook(db: AsyncSession, params: dict, order_id: str) -> str:
    if params.get("Status") != "CONFIRMED":
        return "OK"
    order_data = await cache_get(f"order:{order_id}")
    if not order_data or not isinstance(order_data, dict):
        logger.warning("Unknown order_id in webhook: %s", order_id)
        return "OK"
    user_id = order_data["user_id"]
    row = await db.execute(
        text("SELECT subscription_plan FROM users WHERE id = :id"), {"id": user_id},
    )
    user_row = row.fetchone()
    if user_row and user_row.subscription_plan == "pro":
        logger.info("Webhook duplicate for user %s — already pro, skipping", user_id)
        return "OK"
    await _activate_subscription(db, user_id, order_data.get("plan", "pro"))
    logger.info("Subscription activated for user %s (plan=%s)", user_id, order_data.get("plan"))
    return "OK"


async def _handle_side_job_webhook(db: AsyncSession, params: dict) -> str:
    """Side-job escrow webhook: AUTHORIZED → mark hold succeeded."""
    status = params.get("Status")
    payment_id = str(params.get("PaymentId") or "")
    if not payment_id:
        return "OK"
    if status == "AUTHORIZED":
        await escrow_service.mark_authorized(db, t_bank_payment_id=payment_id)
        await db.commit()
    logger.info("Side-job escrow webhook: status=%s payment_id=%s", status, payment_id)
    return "OK"


@router.post("/webhook", response_class=PlainTextResponse)
async def payment_webhook(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> str:
    """T-Bank webhook — branches on OrderId prefix: 'sj:' → side-job escrow, else subscription."""
    params: dict = await request.json()
    if not verify_notification(dict(params)):
        raise HTTPException(status_code=400, detail="Invalid signature")
    order_id = str(params.get("OrderId", ""))
    if order_id.startswith("sj:"):
        return await _handle_side_job_webhook(db, params)
    return await _handle_subscription_webhook(db, params, order_id)
