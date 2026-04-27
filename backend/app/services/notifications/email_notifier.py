"""Email notifier — facade that picks an EmailProvider based on config.

Mailgun wins when ``config.mailgun_api_key`` is set; otherwise we fall back
to the existing SMTP credentials. Attachments propagate straight through,
so ICS invites ride alongside any other file.
"""

from __future__ import annotations

import logging

from app.config import settings
from app.services.email.base import (
    EmailAttachment,
    EmailDeliveryError,
    EmailEnvelope,
    EmailPermanentError,
    EmailProvider,
)
from app.services.email.mailgun_provider import MailgunEmailProvider
from app.services.email.smtp_provider import SmtpEmailProvider
from app.services.notifications.base import (
    DeliveryReceipt,
    Notifier,
    NotifierError,
    NotifierPermanentError,
    RenderedMessage,
    now_utc,
)

logger = logging.getLogger(__name__)


class EmailNotifier(Notifier):
    channel_type = "email"

    async def send(
        self,
        *,
        config: dict,
        message: RenderedMessage,
    ) -> DeliveryReceipt:
        recipients = _recipients(config)
        if not recipients:
            raise NotifierPermanentError("email: no recipients")
        provider = _pick_provider()
        envelope = EmailEnvelope(
            to=recipients,
            subject=message.subject or "(без темы)",
            html=message.html or message.text,
            text=message.text,
            from_email=config.get("from_email"),
            reply_to=config.get("reply_to"),
            attachments=tuple(
                EmailAttachment(
                    filename=att.filename,
                    content_type=att.content_type,
                    data=att.data,
                )
                for att in message.attachments
            ),
            headers=config.get("headers") or {},
        )
        try:
            receipt = await provider.send(envelope)
        except EmailPermanentError as exc:
            raise NotifierPermanentError(str(exc)) from exc
        except EmailDeliveryError as exc:
            raise NotifierError(str(exc)) from exc
        return DeliveryReceipt(
            channel_type=self.channel_type,
            external_id=receipt.message_id,
            sent_at=now_utc(),
            raw={"provider": receipt.provider, **receipt.raw},
        )


def _recipients(config: dict) -> tuple[str, ...]:
    raw = config.get("to") or config.get("recipients") or []
    if isinstance(raw, str):
        return (raw,)
    return tuple(addr for addr in raw if addr)


def _pick_provider() -> EmailProvider:
    api_key = getattr(settings, "mailgun_api_key", "")
    domain = getattr(settings, "mailgun_domain", "")
    if api_key and domain:
        return MailgunEmailProvider(
            api_key=api_key,
            domain=domain,
            region=getattr(settings, "mailgun_region", "eu"),
        )
    return SmtpEmailProvider()
