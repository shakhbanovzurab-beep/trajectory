"""Shop webhook endpoints: T-Bank payment confirmation."""

from __future__ import annotations

import logging

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import PlainTextResponse
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.services.shop_payment_service import handle_shop_webhook

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/shop/webhook", tags=["shop-webhooks"])


@router.post("/payment", response_class=PlainTextResponse)
async def payment_webhook(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> str:
    """T-Bank webhook for shop order payments."""
    params: dict = await request.json()
    result = await handle_shop_webhook(db, params)
    if result == "INVALID":
        raise HTTPException(status_code=400, detail="Invalid signature")
    return result
