"""SMTP fallback. Используется если Mailgun ключи не заданы."""

from __future__ import annotations

import asyncio
import logging
import smtplib
import ssl
import uuid
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText

from app.config import get_settings
from app.services.email.base import (
    EmailDeliveryError,
    EmailEnvelope,
    EmailPermanentError,
    EmailProvider,
    EmailReceipt,
)

logger = logging.getLogger(__name__)


class SmtpEmailProvider(EmailProvider):
    provider_key = "smtp"

    async def send(self, envelope: EmailEnvelope) -> EmailReceipt:
        settings = get_settings()
        if not settings.smtp_user or not settings.smtp_password:
            raise EmailPermanentError("SMTP не настроен")
        message_id = f"<{uuid.uuid4()}@traektoria.ru>"
        mime = _build_mime(envelope, message_id)
        await asyncio.to_thread(_deliver, mime, envelope.to)
        return EmailReceipt(
            provider="smtp",
            message_id=message_id,
            raw={"host": settings.smtp_host},
        )


def _build_mime(envelope: EmailEnvelope, message_id: str) -> MIMEMultipart:
    settings = get_settings()
    mime = MIMEMultipart("alternative")
    mime["Subject"] = envelope.subject
    mime["From"] = envelope.from_email or settings.smtp_from or settings.smtp_user
    mime["To"] = ", ".join(envelope.to)
    mime["Message-ID"] = message_id
    if envelope.reply_to:
        mime["Reply-To"] = envelope.reply_to
    for header, value in envelope.headers.items():
        mime[header] = value
    mime.attach(MIMEText(envelope.text, "plain", "utf-8"))
    mime.attach(MIMEText(envelope.html, "html", "utf-8"))
    return mime


def _deliver(mime: MIMEMultipart, recipients: tuple[str, ...]) -> None:
    settings = get_settings()
    context = ssl.create_default_context()
    try:
        with _open(settings.smtp_host, settings.smtp_port, context) as smtp:
            if settings.smtp_port not in (465, 8465):
                smtp.starttls(context=context)
            smtp.login(settings.smtp_user, settings.smtp_password)
            smtp.sendmail(mime["From"], list(recipients), mime.as_string())
    except smtplib.SMTPAuthenticationError as exc:
        raise EmailPermanentError(f"smtp auth failed: {exc}") from exc
    except smtplib.SMTPException as exc:
        raise EmailDeliveryError(f"smtp delivery failed: {exc}") from exc


def _open(host: str, port: int, context: ssl.SSLContext) -> smtplib.SMTP:
    """Implicit TLS на 465/8465, иначе обычный SMTP с STARTTLS снаружи."""
    if port in (465, 8465):
        return smtplib.SMTP_SSL(host, port, timeout=20, context=context)
    return smtplib.SMTP(host, port, timeout=20)
