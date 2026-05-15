"""Yandex SmartCaptcha server-side token validation."""
from __future__ import annotations

import logging

import httpx
from fastapi import HTTPException

from app.config import settings

logger = logging.getLogger(__name__)

VALIDATE_URL = "https://smartcaptcha.yandexcloud.net/validate"


async def verify_captcha(token: str | None, ip: str | None = None) -> None:
    """Validate Yandex SmartCaptcha token. Raises HTTPException on failure.

    No-op if YANDEX_SMARTCAPTCHA_SECRET is not configured (dev/local).
    """
    secret = settings.yandex_smartcaptcha_secret
    if not secret:
        return  # captcha disabled
    if not token:
        raise HTTPException(status_code=400, detail="Подтвердите, что вы не робот")

    params = {"secret": secret, "token": token}
    if ip:
        params["ip"] = ip

    try:
        async with httpx.AsyncClient(timeout=5.0) as client:
            resp = await client.get(VALIDATE_URL, params=params)
    except httpx.HTTPError as exc:
        logger.warning("captcha validation http error: %s", exc)
        raise HTTPException(status_code=503, detail="Сервис проверки капчи недоступен") from exc

    if resp.status_code != 200:
        logger.warning("captcha validation non-200: %s %s", resp.status_code, resp.text[:200])
        raise HTTPException(status_code=400, detail="Не удалось проверить капчу")

    data = resp.json()
    if data.get("status") != "ok":
        logger.info("captcha validation failed: %s", data.get("message", "unknown"))
        raise HTTPException(status_code=403, detail="Капча не пройдена")
