"""Notifier interface + delivery receipt DTO.

Every channel backend (Slack, Mattermost, Telegram, email) implements this.
The dispatcher doesn't care which — it just hands over a rendered template
bundle and gets back a :class:`DeliveryReceipt` for audit / retry logic.
"""

from __future__ import annotations

import abc
from dataclasses import dataclass, field
from datetime import datetime, timezone


@dataclass(frozen=True)
class RenderedMessage:
    """A template rendered once, reused across compatible channels."""

    subject: str | None
    text: str
    html: str | None
    attachments: tuple["MessageAttachment", ...] = ()
    extras: dict = field(default_factory=dict)


@dataclass(frozen=True)
class MessageAttachment:
    """A MIME attachment (e.g. ICS invite)."""

    filename: str
    content_type: str
    data: bytes


@dataclass(frozen=True)
class DeliveryReceipt:
    """Outcome of one notifier.send call."""

    channel_type: str
    external_id: str | None  # provider message id, if any
    sent_at: datetime
    raw: dict = field(default_factory=dict)


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


class Notifier(abc.ABC):
    """One channel backend. Kept thin on purpose — no templating here."""

    channel_type: str

    @abc.abstractmethod
    async def send(
        self,
        *,
        config: dict,
        message: RenderedMessage,
    ) -> DeliveryReceipt:
        """Deliver ``message`` using ``config`` (webhook URL, bot token, etc.)."""


class NotifierError(Exception):
    """Retryable delivery failure — dispatcher may re-enqueue."""


class NotifierPermanentError(Exception):
    """Non-retryable delivery failure (bad URL, revoked token)."""
