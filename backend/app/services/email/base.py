"""Email provider interface + shared DTO."""

from __future__ import annotations

import abc
from dataclasses import dataclass, field


@dataclass(frozen=True)
class EmailAttachment:
    filename: str
    content_type: str
    data: bytes


@dataclass(frozen=True)
class EmailEnvelope:
    """Outbound email, provider-agnostic."""

    to: tuple[str, ...]
    subject: str
    html: str
    text: str
    from_email: str | None = None
    reply_to: str | None = None
    attachments: tuple[EmailAttachment, ...] = ()
    headers: dict[str, str] = field(default_factory=dict)


@dataclass(frozen=True)
class EmailReceipt:
    provider: str
    message_id: str | None
    raw: dict = field(default_factory=dict)


class EmailProvider(abc.ABC):
    provider_key: str

    @abc.abstractmethod
    async def send(self, envelope: EmailEnvelope) -> EmailReceipt:
        """Deliver one envelope. Raise on retryable failure."""


class EmailDeliveryError(Exception):
    """Retryable email delivery failure."""


class EmailPermanentError(Exception):
    """Non-retryable: bad credentials, invalid address, policy rejection."""
