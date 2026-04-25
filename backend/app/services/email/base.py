"""Email-провайдер интерфейс + DTO."""

from __future__ import annotations

import abc
from dataclasses import dataclass, field


@dataclass(frozen=True)
class EmailEnvelope:
    """Outbound письмо, не зависит от провайдера."""

    to: tuple[str, ...]
    subject: str
    html: str
    text: str
    from_email: str | None = None
    reply_to: str | None = None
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
        """Доставить одно письмо. Поднять исключение для retry-ошибок."""


class EmailDeliveryError(Exception):
    """Временная ошибка — повторить через ARQ retry."""


class EmailPermanentError(Exception):
    """Постоянная ошибка — не ретраить (плохой email, неверные ключи и т.п.)."""
