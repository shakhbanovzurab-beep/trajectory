"""Telegram bot notifier.

Uses ``sendMessage`` via the global bot token. The chat id is per-employer
(set during ``/start {link_code}``). Parse mode: HTML — our templates keep
formatting simple, and HTML degrades gracefully when Telegram rejects tags.
"""

from __future__ import annotations

import httpx

from app.config import settings
from app.services.notifications.base import (
    DeliveryReceipt,
    Notifier,
    NotifierError,
    NotifierPermanentError,
    RenderedMessage,
    now_utc,
)

_API = "https://api.telegram.org"


class TelegramNotifier(Notifier):
    channel_type = "telegram"

    def __init__(self, http: httpx.AsyncClient | None = None) -> None:
        self._http = http

    async def send(
        self,
        *,
        config: dict,
        message: RenderedMessage,
    ) -> DeliveryReceipt:
        chat_id = config.get("chat_id")
        if not chat_id:
            raise NotifierPermanentError("telegram: chat_id missing")
        token = config.get("bot_token") or settings.telegram_bot_token
        if not token:
            raise NotifierPermanentError("telegram: bot token not configured")
        url = f"{_API}/bot{token}/sendMessage"
        payload = {
            "chat_id": chat_id,
            "text": message.html or message.text,
            "parse_mode": "HTML" if message.html else None,
            "disable_web_page_preview": True,
        }
        async with self._client() as http:
            resp = await http.post(url, json={k: v for k, v in payload.items() if v is not None})
        return _parse_response(resp, self.channel_type)

    def _client(self) -> httpx.AsyncClient:
        if self._http is not None:
            return _NullCloser(self._http)
        return httpx.AsyncClient(timeout=10)


def _parse_response(resp: httpx.Response, channel_type: str) -> DeliveryReceipt:
    if 200 <= resp.status_code < 300:
        data = _safe_json(resp)
        result = data.get("result") or {}
        return DeliveryReceipt(
            channel_type=channel_type,
            external_id=str(result.get("message_id")) if result else None,
            sent_at=now_utc(),
            raw=data,
        )
    if resp.status_code in (400, 401, 403, 404):
        raise NotifierPermanentError(f"telegram {resp.status_code}: {resp.text[:200]}")
    raise NotifierError(f"telegram {resp.status_code}: {resp.text[:200]}")


def _safe_json(resp: httpx.Response) -> dict:
    try:
        return resp.json()
    except Exception:  # noqa: BLE001
        return {}


class _NullCloser:
    def __init__(self, http: httpx.AsyncClient) -> None:
        self._http = http

    async def __aenter__(self) -> httpx.AsyncClient:
        return self._http

    async def __aexit__(self, *exc: object) -> None:
        return None
