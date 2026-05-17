"""SMTP fallback email provider.

Re-uses the existing ``smtp_*`` settings so a stock deployment can send mail
without any Phase 4 config. Attachments are embedded via ``email.mime``;
Mailgun is still preferred in prod for deliverability.
"""

from __future__ import annotations

import asyncio
import logging
import smtplib
import ssl
import uuid
from email.mime.base import MIMEBase
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText

from app.config import settings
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
        if not settings.smtp_user or not settings.smtp_password:
            raise EmailPermanentError("SMTP not configured")
        message_id = f"<{uuid.uuid4()}@x-trajectory.ru>"
        mime = _build_mime(envelope, message_id)
        await asyncio.to_thread(_deliver, mime, envelope.to)
        return EmailReceipt(
            provider="smtp", message_id=message_id, raw={"host": settings.smtp_host},
        )


def _build_mime(envelope: EmailEnvelope, message_id: str) -> MIMEMultipart:
    mime = MIMEMultipart("mixed")
    mime["Subject"] = envelope.subject
    mime["From"] = envelope.from_email or settings.smtp_from or settings.smtp_user
    mime["To"] = ", ".join(envelope.to)
    mime["Message-ID"] = message_id
    if envelope.reply_to:
        mime["Reply-To"] = envelope.reply_to
    for header, value in envelope.headers.items():
        mime[header] = value

    alt = MIMEMultipart("alternative")
    alt.attach(MIMEText(envelope.text, "plain", "utf-8"))
    alt.attach(MIMEText(envelope.html, "html", "utf-8"))
    mime.attach(alt)

    for att in envelope.attachments:
        _attach(mime, att)
    return mime


def _attach(mime: MIMEMultipart, att) -> None:  # noqa: ANN001
    maintype, _, subtype = att.content_type.partition("/")
    part = MIMEBase(maintype or "application", subtype or "octet-stream")
    part.set_payload(att.data)
    part.add_header(
        "Content-Disposition", f'attachment; filename="{att.filename}"',
    )
    mime.attach(part)


def _deliver(mime: MIMEMultipart, recipients: tuple[str, ...]) -> None:
    context = ssl.create_default_context()
    try:
        with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=20) as smtp:
            smtp.starttls(context=context)
            smtp.login(settings.smtp_user, settings.smtp_password)
            smtp.sendmail(mime["From"], list(recipients), mime.as_string())
    except smtplib.SMTPAuthenticationError as exc:
        raise EmailPermanentError(f"smtp auth failed: {exc}") from exc
    except smtplib.SMTPException as exc:
        raise EmailDeliveryError(f"smtp delivery failed: {exc}") from exc
