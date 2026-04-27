"""Telegram Bot API webhook endpoint.

Telegram posts every channel update here. We validate the secret header,
enqueue the payload to the ingest service (fire-and-forget) and ack 200 OK
immediately so Telegram does not retry while the LLM extraction runs.
"""
from __future__ import annotations

import asyncio
import hmac
import logging
from typing import Any

from fastapi import APIRouter, Header, HTTPException, Request

from app.config import settings
from app.services import telegram_ingest_service

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/telegram", tags=["telegram"])


def _verify_secret(header_value: str | None) -> None:
    expected = settings.telegram_webhook_secret
    if not expected:
        raise HTTPException(status_code=503, detail="Webhook is not configured")
    if not header_value or not hmac.compare_digest(header_value, expected):
        raise HTTPException(status_code=401, detail="Invalid secret")


@router.post("/webhook", include_in_schema=False)
async def telegram_webhook(
    request: Request,
    x_telegram_bot_api_secret_token: str | None = Header(default=None),
) -> dict[str, bool]:
    _verify_secret(x_telegram_bot_api_secret_token)
    try:
        update: dict[str, Any] = await request.json()
    except Exception:
        raise HTTPException(status_code=400, detail="Invalid JSON") from None
    if not isinstance(update, dict):
        raise HTTPException(status_code=400, detail="Invalid payload")

    asyncio.create_task(telegram_ingest_service.handle_channel_post(update))
    return {"ok": True}
