"""Slack incoming-webhook notifier.

We don't use the Bot Token API here — incoming webhooks are enough for
scheduled-interview announcements, keep the permission footprint small, and
don't require app installation in every workspace. If a team needs threads
or updates, they can swap the channel type to ``slack_bot`` later.
"""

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


class SlackNotifier(Notifier):
    channel_type = "slack"

    def __init__(self, http: httpx.AsyncClient | None = None) -> None:
        self._http = http

    async def send(
        self,
        *,
        config: dict,
        message: RenderedMessage,
    ) -> DeliveryReceipt:
        webhook_url = config.get("webhook_url")
        if not webhook_url:
            raise NotifierPermanentError("slack: webhook_url missing")
        payload = _payload(message)
        async with self._client() as http:
            resp = await http.post(webhook_url, json=payload)
        _raise_for_status(resp)
        return DeliveryReceipt(
            channel_type=self.channel_type,
            external_id=None,
            sent_at=now_utc(),
            raw={"status": resp.status_code},
        )

    def _client(self) -> httpx.AsyncClient:
        if self._http is not None:
            return _NullCloser(self._http)
        return httpx.AsyncClient(timeout=10)


def _payload(message: RenderedMessage) -> dict:
    blocks = [
        {"type": "section", "text": {"type": "mrkdwn", "text": message.text}},
    ]
    return {"text": message.subject or message.text[:120], "blocks": blocks}


def _raise_for_status(resp: httpx.Response) -> None:
    if 200 <= resp.status_code < 300:
        return
    if resp.status_code in (400, 404, 410):
        raise NotifierPermanentError(f"slack {resp.status_code}: {resp.text[:200]}")
    raise NotifierError(f"slack {resp.status_code}: {resp.text[:200]}")


class _NullCloser:
    def __init__(self, http: httpx.AsyncClient) -> None:
        self._http = http

    async def __aenter__(self) -> httpx.AsyncClient:
        return self._http

    async def __aexit__(self, *exc: object) -> None:
        return None
