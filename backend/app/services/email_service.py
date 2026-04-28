"""Transactional email notifications for subscription lifecycle events."""

from __future__ import annotations

import logging
import smtplib
from datetime import datetime
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText

from app.config import settings
from app.services.auth_service import _LOGO_IMG  # reuse shared logo

logger = logging.getLogger(__name__)

_DATE_FMT = "%d.%m.%Y"

_WRAPPER_START = (
    "<!DOCTYPE html><html lang='ru'><head>"
    "<meta charset='utf-8'>"
    "<meta name='viewport' content='width=device-width,initial-scale=1'>"
    "<title>{title}</title></head>"
    "<body style='margin:0;padding:0;background:#f0f0f0;"
    "font-family:Inter,-apple-system,BlinkMacSystemFont,Segoe UI,sans-serif'>"
    "<table width='100%' cellpadding='0' cellspacing='0'"
    " style='background:#f0f0f0;padding:48px 16px'>"
    "<tr><td align='center'>"
    "<table width='100%' style='max-width:480px;background:#ffffff;"
    "border:2px solid #111111;border-radius:16px;overflow:hidden'>"
    "<tr><td style='background:#ffffff;padding:28px 40px;"
    "border-bottom:2px solid #111111'>"
    "<table cellpadding='0' cellspacing='0'><tr>"
    "<td style='vertical-align:middle;padding-right:14px'>{logo}</td>"
    "<td style='vertical-align:middle'>"
    "<div style='font-size:22px;font-weight:700;"
    "color:#111111;letter-spacing:-0.5px'>Trajectory</div>"
    "<div style='font-size:12px;color:#555555;"
    "margin-top:2px'>Платформа карьерного роста</div>"
    "</td></tr></table></td></tr>"
    "<tr><td style='padding:36px 40px 32px;border-bottom:2px solid #111111'>"
)

_WRAPPER_END = (
    "</td></tr>"
    "<tr><td style='padding:20px 40px;background:#ffffff;"
    "border-top:2px solid #111111'>"
    "<p style='margin:0;font-size:12px;color:#555555;text-align:center'>"
    "© 2026 Trajectory · Это автоматическое письмо, не отвечайте на него"
    "</p></td></tr>"
    "</table></td></tr></table></body></html>"
)

_INFO_BOX = (
    "<div style='border:2px solid #111111;border-radius:12px;"
    "padding:24px 28px;margin-bottom:28px'>"
    "{rows}"
    "</div>"
)

_INFO_ROW = (
    "<table width='100%' cellpadding='0' cellspacing='0'"
    " style='border-bottom:1px solid #eeeeee'>"
    "<tr>"
    "<td style='font-size:13px;color:#555555;padding:8px 0'>{label}</td>"
    "<td style='font-size:13px;font-weight:600;color:#111111;"
    "text-align:right;padding:8px 0'>{value}</td>"
    "</tr></table>"
)

_BTN = (
    "<a href='https://trajectory.tech/dashboard'"
    " style='display:inline-block;background:#111111;color:#ffffff;"
    "font-size:14px;font-weight:600;padding:12px 28px;border-radius:8px;"
    "text-decoration:none;letter-spacing:0.2px'>Перейти на платформу</a>"
)

_RENEW_BTN = (
    "<a href='https://trajectory.tech/upgrade'"
    " style='display:inline-block;background:#111111;color:#ffffff;"
    "font-size:14px;font-weight:600;padding:12px 28px;border-radius:8px;"
    "text-decoration:none;letter-spacing:0.2px'>Продлить подписку</a>"
)


def _send(to_email: str, subject: str, html: str) -> bool:
    if not (settings.smtp_user and settings.smtp_password):
        logger.warning("SMTP not configured, skipping email to %s", to_email)
        return True
    try:
        msg = MIMEMultipart()
        msg["From"] = settings.smtp_from or settings.smtp_user
        msg["To"] = to_email
        msg["Subject"] = subject
        msg.attach(MIMEText(html, "html", "utf-8"))
        if settings.smtp_port == 465:
            with smtplib.SMTP_SSL(settings.smtp_host, settings.smtp_port, timeout=10) as srv:
                srv.login(settings.smtp_user, settings.smtp_password)
                srv.send_message(msg)
        else:
            with smtplib.SMTP(settings.smtp_host, settings.smtp_port, timeout=10) as srv:
                srv.starttls()
                srv.login(settings.smtp_user, settings.smtp_password)
                srv.send_message(msg)
        return True
    except Exception as exc:
        logger.error("Failed to send email to %s: %s", to_email, exc)
        return False


def _build_activation_email(name: str, plan: str, start: datetime, end: datetime) -> str:
    plan_label = "Pro Годовой" if plan == "annual" else "Pro"
    rows = (
        _INFO_ROW.format(label="Тариф", value=plan_label)
        + _INFO_ROW.format(label="Действует с", value=start.strftime(_DATE_FMT))
        + _INFO_ROW.format(label="Действует по", value=end.strftime(_DATE_FMT))
    )
    body = (
        f"<p style='margin:0 0 8px;font-size:20px;font-weight:600;color:#111111'>"
        f"Добро пожаловать в Pro!</p>"
        f"<p style='margin:0 0 28px;font-size:14px;color:#555555;line-height:1.6'>"
        f"Привет, {name}! Ваша подписка Trajectory Pro активирована. "
        f"Теперь вам доступны тренажёр собеседований, сообщества, "
        f"безлимитный AI-чат и все эксклюзивные функции платформы.</p>"
        + _INFO_BOX.format(rows=rows)
        + (
            "<p style='margin:0 0 24px;font-size:13px;color:#777777;line-height:1.6'>"
            "Если у вас появятся вопросы — пишите в поддержку через платформу.</p>"
        )
        + _BTN
    )
    header = _WRAPPER_START.format(title="Trajectory Pro активирован", logo=_LOGO_IMG)
    return header + body + _WRAPPER_END


def _build_expiry_reminder_email(name: str, end: datetime, days_left: int) -> str:
    rows = _INFO_ROW.format(label="Подписка истекает", value=end.strftime(_DATE_FMT))
    body = (
        f"<p style='margin:0 0 8px;font-size:20px;font-weight:600;color:#111111'>"
        f"Ваша подписка заканчивается через {days_left} дн.</p>"
        f"<p style='margin:0 0 28px;font-size:14px;color:#555555;line-height:1.6'>"
        f"Привет, {name}! Напоминаем, что ваша подписка Trajectory Pro истекает совсем скоро. "
        f"После окончания подписки доступ к Pro-функциям будет ограничен.</p>"
        + _INFO_BOX.format(rows=rows)
        + (
            "<p style='margin:0 0 24px;font-size:13px;color:#777777;line-height:1.6'>"
            "Продлите подписку, чтобы не потерять доступ к тренажёру собеседований, "
            "сообществам и безлимитному AI-чату.</p>"
        )
        + _RENEW_BTN
    )
    header = _WRAPPER_START.format(title="Подписка Trajectory Pro истекает", logo=_LOGO_IMG)
    return header + body + _WRAPPER_END


def send_subscription_activated(
    to_email: str,
    name: str,
    plan: str,
    start: datetime,
    end: datetime,
) -> bool:
    subject = "Trajectory Pro — подписка активирована"
    html = _build_activation_email(name, plan, start, end)
    return _send(to_email, subject, html)


def _build_reset_password_email(name: str, reset_url: str) -> str:
    body = (
        "<p style='margin:0 0 8px;font-size:20px;font-weight:600;color:#111111'>"
        "Сброс пароля</p>"
        "<p style='margin:0 0 28px;font-size:14px;color:#555555;line-height:1.6'>"
        f"Привет, {name}! Мы получили запрос на сброс пароля для вашего аккаунта. "
        "Нажмите на кнопку ниже, чтобы установить новый пароль. "
        "Ссылка действительна 15 минут.</p>"
        "<div style='text-align:center;margin-bottom:28px'>"
        f"<a href='{reset_url}'"
        " style='display:inline-block;background:#111111;color:#ffffff;"
        "font-size:14px;font-weight:600;padding:12px 32px;border-radius:8px;"
        "text-decoration:none;letter-spacing:0.2px'>Сбросить пароль</a>"
        "</div>"
        "<p style='margin:0 0 8px;font-size:12px;color:#999999;line-height:1.6'>"
        "Если вы не запрашивали сброс пароля — просто проигнорируйте это письмо.</p>"
        "<p style='margin:0;font-size:11px;color:#bbbbbb;word-break:break-all'>"
        f"{reset_url}</p>"
    )
    header = _WRAPPER_START.format(title="Сброс пароля — Trajectory", logo=_LOGO_IMG)
    return header + body + _WRAPPER_END


def send_password_reset(to_email: str, name: str, reset_url: str) -> bool:
    subject = "Trajectory — сброс пароля"
    html = _build_reset_password_email(name, reset_url)
    return _send(to_email, subject, html)


def send_subscription_expiry_reminder(
    to_email: str,
    name: str,
    end: datetime,
    days_left: int,
) -> bool:
    subject = f"Trajectory Pro — подписка истекает через {days_left} дн."
    html = _build_expiry_reminder_email(name, end, days_left)
    return _send(to_email, subject, html)
