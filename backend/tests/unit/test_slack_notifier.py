"""Slack notifier — response classification and payload shape."""

from __future__ import annotations

import httpx
import pytest
import respx

from app.services.notifications.base import (
    NotifierError,
    NotifierPermanentError,
    RenderedMessage,
)
from app.services.notifications.slack_notifier import SlackNotifier


def _message() -> RenderedMessage:
    return RenderedMessage(subject="Subj", text="hello *world*", html=None)


@respx.mock
async def test_slack_success_returns_receipt():
    route = respx.post("https://hooks.slack.com/services/abc/def").respond(200, text="ok")
    async with httpx.AsyncClient() as http:
        receipt = await SlackNotifier(http=http).send(
            config={"webhook_url": "https://hooks.slack.com/services/abc/def"},
            message=_message(),
        )
    assert receipt.channel_type == "slack"
    body = route.calls.last.request.content
    assert b'"blocks"' in body


async def test_missing_webhook_url_permanent_error():
    with pytest.raises(NotifierPermanentError):
        await SlackNotifier().send(config={}, message=_message())


@respx.mock
async def test_slack_404_is_permanent():
    respx.post("https://hooks.slack.com/x").respond(404, text="no such hook")
    async with httpx.AsyncClient() as http:
        with pytest.raises(NotifierPermanentError):
            await SlackNotifier(http=http).send(
                config={"webhook_url": "https://hooks.slack.com/x"},
                message=_message(),
            )


@respx.mock
async def test_slack_503_is_retryable():
    respx.post("https://hooks.slack.com/y").respond(503, text="down")
    async with httpx.AsyncClient() as http:
        with pytest.raises(NotifierError):
            await SlackNotifier(http=http).send(
                config={"webhook_url": "https://hooks.slack.com/y"},
                message=_message(),
            )
