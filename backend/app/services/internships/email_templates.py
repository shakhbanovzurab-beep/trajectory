"""HTML email templates for the internship lifecycle.

Mirrors the wrapper/inline-CSS pattern used in `app.services.email_service`.
All sends are best-effort — SMTP unavailability is logged, not raised.
"""

from __future__ import annotations

import logging
import smtplib
from email.mime.multipart import MIMEMultipart
from email.mime.text import MIMEText

from app.config import settings
from app.services.auth_service import _LOGO_IMG

logger = logging.getLogger(__name__)

_HUB_BTN = (
    "<a href='https://trajectory.tech/internships'"
    " style='display:inline-block;background:#111111;color:#ffffff;"
    "font-size:14px;font-weight:600;padding:12px 28px;border-radius:8px;"
    "text-decoration:none;letter-spacing:0.2px'>Открыть раздел стажировок</a>"
)

_EMP_BTN = (
    "<a href='https://trajectory.tech/employer/internships'"
    " style='display:inline-block;background:#111111;color:#ffffff;"
    "font-size:14px;font-weight:600;padding:12px 28px;border-radius:8px;"
    "text-decoration:none;letter-spacing:0.2px'>Открыть кабинет компании</a>"
)

_TRAJ_BTN = (
    "<a href='https://trajectory.tech/internships/trajectory'"
    " style='display:inline-block;background:#111111;color:#ffffff;"
    "font-size:14px;font-weight:600;padding:12px 28px;border-radius:8px;"
    "text-decoration:none;letter-spacing:0.2px'>Посмотреть траекторию</a>"
)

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
    "<tr><td align='center' style='background:#ffffff;padding:28px 40px;"
    "border-bottom:2px solid #111111;text-align:center'>{logo}</td></tr>"
    "<tr><td style='padding:36px 40px 32px;border-bottom:2px solid #111111'>"
)

_WRAPPER_END = (
    "</td></tr>"
    "<tr><td style='padding:20px 40px;background:#ffffff;"
    "border-top:2px solid #111111'>"
    "<p style='margin:0;font-size:12px;color:#555555;text-align:center'>"
    "© 2026 Траектория · Это автоматическое письмо, не отвечайте на него"
    "</p></td></tr>"
    "</table></td></tr></table></body></html>"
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
    except Exception as exc:  # noqa: BLE001 — email best-effort
        logger.error("Failed to send internship email to %s: %s", to_email, exc)
        return False


def _wrap(title: str, body: str) -> str:
    header = _WRAPPER_START.format(title=title, logo=_LOGO_IMG)
    return header + body + _WRAPPER_END


def _heading(text: str) -> str:
    return (
        f"<p style='margin:0 0 12px;font-size:20px;font-weight:600;color:#111111'>"
        f"{text}</p>"
    )


def _paragraph(text: str) -> str:
    return (
        f"<p style='margin:0 0 20px;font-size:14px;color:#555555;line-height:1.6'>"
        f"{text}</p>"
    )


def send_pre_start_student(
    to_email: str, name: str, period_name: str, starts_at: str,
) -> bool:
    subject = "Скоро старт стажировки — Траектория"
    body = (
        _heading(f"Привет, {name}!")
        + _paragraph(
            f"Через неделю стартует период стажировок «{period_name}» ({starts_at}). "
            "Выберите компанию заранее — мест меньше, чем кандидатов."
        )
        + "<div style='text-align:center;margin-top:8px'>" + _HUB_BTN + "</div>"
    )
    return _send(to_email, subject, _wrap(subject, body))


def send_pre_start_company(
    to_email: str, name: str, period_name: str, starts_at: str,
) -> bool:
    subject = "Стажёрский поток скоро начнётся — Траектория"
    body = (
        _heading(f"Здравствуйте, {name}!")
        + _paragraph(
            f"Период стажировок «{period_name}» начинается {starts_at}. "
            "Обновите профиль компании и пригласите подходящих студентов уже сейчас."
        )
        + "<div style='text-align:center;margin-top:8px'>" + _EMP_BTN + "</div>"
    )
    return _send(to_email, subject, _wrap(subject, body))


def send_application_received(
    to_email: str, company_name: str, student_name: str,
) -> bool:
    subject = "Новая заявка на стажировку — Траектория"
    body = (
        _heading(f"Здравствуйте, {company_name}!")
        + _paragraph(f"{student_name} подал(а) заявку на стажировку.")
        + "<div style='text-align:center;margin-top:8px'>" + _EMP_BTN + "</div>"
    )
    return _send(to_email, subject, _wrap(subject, body))


def send_application_decision(
    to_email: str, student_name: str, company_name: str,
    *, accepted: bool, rejection_reason: str | None,
) -> bool:
    if accepted:
        subject = "Заявка на стажировку принята — Траектория"
        body = (
            _heading(f"Привет, {student_name}!")
            + _paragraph(
                f"Компания {company_name} приняла вашу заявку. "
                "Подпишите соглашение через НЭП в личном кабинете."
            )
            + "<div style='text-align:center;margin-top:8px'>" + _HUB_BTN + "</div>"
        )
    else:
        subject = "Заявка на стажировку отклонена — Траектория"
        body = (
            _heading(f"Привет, {student_name}!")
            + _paragraph(
                f"Компания {company_name} отклонила заявку. "
                f"Причина: {rejection_reason or 'не указана'}. "
                "Не расстраивайтесь — попробуйте подать заявку в другую компанию."
            )
            + "<div style='text-align:center;margin-top:8px'>" + _HUB_BTN + "</div>"
        )
    return _send(to_email, subject, _wrap(subject, body))


def send_invitation(to_email: str, student_name: str, company_name: str) -> bool:
    subject = "Приглашение на стажировку — Траектория"
    body = (
        _heading(f"Привет, {student_name}!")
        + _paragraph(
            f"Компания {company_name} приглашает вас пройти стажировку. "
            "Откройте предложение в личном кабинете и примите решение."
        )
        + "<div style='text-align:center;margin-top:8px'>" + _HUB_BTN + "</div>"
    )
    return _send(to_email, subject, _wrap(subject, body))


def send_completion_review(
    to_email: str, name: str, counterparty_name: str,
) -> bool:
    subject = "Стажировка завершена — оставьте отзыв"
    body = (
        _heading(f"Привет, {name}!")
        + _paragraph(
            f"Стажировка завершена. Поделитесь оценкой о {counterparty_name} — "
            "это поможет улучшать матчинг будущих потоков."
        )
        + "<div style='text-align:center;margin-top:8px'>" + _HUB_BTN + "</div>"
    )
    return _send(to_email, subject, _wrap(subject, body))


def send_trajectory_ready(to_email: str, student_name: str) -> bool:
    subject = "Образовательная траектория готова — Траектория"
    body = (
        _heading(f"Привет, {student_name}!")
        + _paragraph(
            "По итогам стажировки сформирована индивидуальная образовательная "
            "траектория: навыки для развития, шаги обучения и карьерные направления."
        )
        + "<div style='text-align:center;margin-top:8px'>" + _TRAJ_BTN + "</div>"
    )
    return _send(to_email, subject, _wrap(subject, body))
