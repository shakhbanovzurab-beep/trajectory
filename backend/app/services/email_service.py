"""Фасад поверх email-провайдеров.

Логика выбора провайдера: если задан `MAILGUN_API_KEY`+`MAILGUN_DOMAIN` —
используется Mailgun, иначе SMTP. Если оба не настроены — письмо логируется,
но не отправляется (dev-режим). Sync-вызовы всех endpoint'ов не блокируем —
отправку делегируем в ARQ через `enqueue_email`.
"""

from __future__ import annotations

import logging
from html import escape

from app.config import get_settings
from app.services.email.base import (
    EmailDeliveryError,
    EmailEnvelope,
    EmailPermanentError,
    EmailProvider,
    EmailReceipt,
)
from app.services.email.mailgun_provider import MailgunEmailProvider
from app.services.email.smtp_provider import SmtpEmailProvider

logger = logging.getLogger(__name__)


def _select_provider() -> EmailProvider | None:
    settings = get_settings()
    if settings.mailgun_api_key and settings.mailgun_domain:
        return MailgunEmailProvider(
            api_key=settings.mailgun_api_key,
            domain=settings.mailgun_domain,
            region=settings.mailgun_region,
        )
    if settings.smtp_host and settings.smtp_user and settings.smtp_password:
        return SmtpEmailProvider()
    return None


def _default_from() -> str:
    settings = get_settings()
    return settings.mailgun_from or settings.smtp_from or "no-reply@traektoria.ru"


async def deliver(envelope: EmailEnvelope) -> EmailReceipt | None:
    """Отправить одно письмо синхронно. Возвращает None если провайдер не настроен."""
    provider = _select_provider()
    if provider is None:
        logger.info("Email skipped (no provider): to=%s subject=%s", envelope.to, envelope.subject)
        return None
    try:
        receipt = await provider.send(envelope)
        logger.info(
            "Email sent via %s: id=%s to=%s",
            receipt.provider,
            receipt.message_id,
            envelope.to,
        )
        return receipt
    except EmailPermanentError as exc:
        logger.error("Email permanent error: %s", exc)
        return None
    except EmailDeliveryError:
        logger.warning("Email delivery error — будет retry в ARQ")
        raise


def build_verification_code_email(to_email: str, code: str) -> EmailEnvelope:
    settings = get_settings()
    safe_code = escape(code)
    text = (
        f"Ваш код подтверждения для Траектории: {code}\n"
        "Код действителен 15 минут.\n\n"
        "Если вы не запрашивали этот код — просто игнорируйте письмо."
    )
    html = _wrap_html(
        title="Подтверждение email",
        body=(
            f"<p>Ваш код подтверждения для <strong>Траектории</strong>:</p>"
            f"<p style='font-size:32px;font-weight:800;letter-spacing:8px;"
            f"text-align:center;margin:24px 0;'>{safe_code}</p>"
            "<p style='color:#6b7280;'>Код действителен 15 минут.</p>"
        ),
    )
    return EmailEnvelope(
        to=(to_email,),
        subject="Траектория — код подтверждения",
        html=html,
        text=text,
        from_email=_default_from(),
        reply_to=settings.smtp_user or None,
    )


def build_password_reset_email(to_email: str, reset_url: str) -> EmailEnvelope:
    settings = get_settings()
    safe_url = escape(reset_url)
    text = (
        "Чтобы сбросить пароль в Траектории, перейдите по ссылке:\n"
        f"{reset_url}\n\n"
        "Ссылка действительна 1 час. Если вы не запрашивали сброс — "
        "игнорируйте письмо."
    )
    html = _wrap_html(
        title="Сброс пароля",
        body=(
            "<p>Чтобы сбросить пароль в <strong>Траектории</strong>, нажмите кнопку ниже:</p>"
            f"<p style='text-align:center;margin:32px 0;'>"
            f"<a href='{safe_url}' style='background:#111827;color:#fff;"
            "padding:12px 24px;border-radius:8px;text-decoration:none;"
            f"font-weight:600;'>Сбросить пароль</a></p>"
            "<p style='color:#6b7280;'>Ссылка действительна 1 час.</p>"
            "<p style='color:#6b7280;font-size:12px;'>"
            f"Если кнопка не работает — скопируйте URL: {safe_url}</p>"
        ),
    )
    return EmailEnvelope(
        to=(to_email,),
        subject="Траектория — сброс пароля",
        html=html,
        text=text,
        from_email=_default_from(),
        reply_to=settings.smtp_user or None,
    )


_BRAND_SVG = (
    "<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 1080 220' "
    "width='216' height='44' fill='#111827' role='img' aria-label='Траектория'>"
    "<text x='0' y='190' font-family='Inter, -apple-system, Segoe UI, sans-serif' "
    "font-size='170' font-weight='900' textLength='1000' lengthAdjust='spacingAndGlyphs'>"
    "Траектория</text>"
    "<polyline points='905,66 950,28 995,66' fill='none' stroke='#111827' "
    "stroke-width='22' stroke-linecap='round' stroke-linejoin='round' />"
    "</svg>"
)


def _wrap_html(*, title: str, body: str) -> str:
    return (
        "<!doctype html><html><head><meta charset='utf-8'><meta name='viewport' "
        "content='width=device-width,initial-scale=1'></head>"
        "<body style='font-family:-apple-system,BlinkMacSystemFont,Inter,Segoe UI,"
        "sans-serif;background:#f9fafb;margin:0;padding:24px;'>"
        "<div style='max-width:520px;margin:0 auto;background:#fff;border-radius:12px;"
        "border:1px solid #e5e7eb;padding:32px;'>"
        f"<div style='margin-bottom:24px;'>{_BRAND_SVG}</div>"
        f"<h1 style='font-size:20px;margin:0 0 16px 0;'>{escape(title)}</h1>"
        f"{body}"
        "<hr style='border:none;border-top:1px solid #e5e7eb;margin:24px 0;'>"
        "<p style='font-size:12px;color:#9ca3af;margin:0;'>© Траектория</p>"
        "</div></body></html>"
    )
