"""Mattermost incoming-webhook notifier. Surface-compatible with Slack."""

from __future__ import annotations

import httpx

from app.services.notifications.base import (
    DeliveryReceipt,
    Notifier,
    NotifierError,
    NotifierPermanentError,
    RenderedMessage,
    now_utc,
)


class MattermostNotifier(Notifier):
    channel_type = "mattermost"

    def __init__(self, http: httpx.AsyncClient | None = None) -> None:
        self._http = http

    async def send(
        self,
        *,
        config: dict,
        message: RenderedMessage,
    ) -> DeliveryReceipt:
        url = config.get("webhook_url")
        if not url:
            raise NotifierPermanentError("mattermost: webhook_url missing")
        payload = {"text": message.text}
        if message.subject:
            payload["username"] = config.get("username", "Trajectory")
        async with self._client() as http:
            resp = await http.post(url, json=payload)
        if 200 <= resp.status_code < 300:
            return DeliveryReceipt(
                channel_type=self.channel_type,
                external_id=None,
                sent_at=now_utc(),
                raw={"status": resp.status_code},
            )
        if resp.status_code in (400, 404, 410):
            raise NotifierPermanentError(
                f"mattermost {resp.status_code}: {resp.text[:200]}",
            )
        raise NotifierError(f"mattermost {resp.status_code}: {resp.text[:200]}")

    def _client(self) -> httpx.AsyncClient:
        if self._http is not None:
            return _NullCloser(self._http)
        return httpx.AsyncClient(timeout=10)


class _NullCloser:
    def __init__(self, http: httpx.AsyncClient) -> None:
        self._http = http

    async def __aenter__(self) -> httpx.AsyncClient:
        return self._http

    async def __aexit__(self, *exc: object) -> None:
        return None
