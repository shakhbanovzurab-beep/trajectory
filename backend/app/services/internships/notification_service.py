"""Internship notifications — email + in-app fan-out helpers."""

from __future__ import annotations

import asyncio
import logging

from sqlalchemy.ext.asyncio import AsyncSession

from app.services import notification_service as inbox
from app.services.internships import email_templates as tmpl

logger = logging.getLogger(__name__)


def _safe_send(coro_factory) -> None:
    try:
        loop = asyncio.get_running_loop()
        loop.create_task(asyncio.to_thread(coro_factory))
    except RuntimeError:
        try:
            coro_factory()
        except Exception as exc:  # noqa: BLE001
            logger.error("Email send failed: %s", exc)


async def notify_pre_start_student(
    db: AsyncSession, *, student_id: str, student_email: str,
    student_name: str, period_name: str, starts_at: str,
) -> None:
    await inbox.create(
        db,
        user_id=student_id,
        kind="internship_pre_start",
        title="Стажировка скоро начнётся",
        body=f"Период «{period_name}» стартует {starts_at}. Выберите компанию.",
        link_url="/internships",
    )
    _safe_send(lambda: tmpl.send_pre_start_student(
        student_email, student_name, period_name, starts_at,
    ))


async def notify_pre_start_company(
    db: AsyncSession, *, company_user_id: str, company_email: str,
    company_name: str, period_name: str, starts_at: str,
) -> None:
    await inbox.create(
        db,
        user_id=company_user_id,
        kind="internship_pre_start",
        title="Стажировка скоро начнётся",
        body=f"Период «{period_name}» стартует {starts_at}. Подготовьте профиль.",
        link_url="/employer/internships",
    )
    _safe_send(lambda: tmpl.send_pre_start_company(
        company_email, company_name, period_name, starts_at,
    ))


async def notify_application_received(
    db: AsyncSession, *, company_user_id: str, company_email: str,
    company_name: str, student_name: str, app_id: str,
) -> None:
    await inbox.create(
        db,
        user_id=company_user_id,
        kind="internship_application_received",
        title="Новая заявка на стажировку",
        body=f"{student_name} подал(а) заявку.",
        link_url="/employer/internships",
        payload={"application_id": app_id},
    )
    _safe_send(lambda: tmpl.send_application_received(
        company_email, company_name, student_name,
    ))


async def notify_application_decision(
    db: AsyncSession, *, student_id: str, student_email: str, student_name: str,
    company_name: str, accepted: bool, rejection_reason: str | None = None,
) -> None:
    if accepted:
        title = "Заявка на стажировку принята"
        body = f"Компания {company_name} приняла вашу заявку. Подпишите соглашение."
        kind = "internship_application_accepted"
    else:
        title = "Заявка на стажировку отклонена"
        body = (
            f"Компания {company_name} отклонила заявку. "
            f"Причина: {rejection_reason or 'не указана'}"
        )
        kind = "internship_application_rejected"
    await inbox.create(
        db,
        user_id=student_id,
        kind=kind,
        title=title,
        body=body,
        link_url="/internships",
    )
    _safe_send(lambda: tmpl.send_application_decision(
        student_email, student_name, company_name,
        accepted=accepted, rejection_reason=rejection_reason,
    ))


async def notify_company_invitation(
    db: AsyncSession, *, student_id: str, student_email: str, student_name: str,
    company_name: str, app_id: str,
) -> None:
    await inbox.create(
        db,
        user_id=student_id,
        kind="internship_invitation",
        title="Приглашение на стажировку",
        body=f"Компания {company_name} приглашает вас на стажировку.",
        link_url="/internships",
        payload={"application_id": app_id},
    )
    _safe_send(lambda: tmpl.send_invitation(
        student_email, student_name, company_name,
    ))


async def notify_completion_review_request(
    db: AsyncSession, *, user_id: str, email: str, name: str,
    counterparty_name: str, agreement_id: str,
) -> None:
    await inbox.create(
        db,
        user_id=user_id,
        kind="internship_completed",
        title="Стажировка завершена",
        body=f"Оставьте отзыв о {counterparty_name}.",
        link_url="/internships",
        payload={"agreement_id": agreement_id},
    )
    _safe_send(lambda: tmpl.send_completion_review(
        email, name, counterparty_name,
    ))


async def notify_trajectory_ready(
    db: AsyncSession, *, student_id: str, student_email: str, student_name: str,
) -> None:
    await inbox.create(
        db,
        user_id=student_id,
        kind="internship_trajectory_ready",
        title="Образовательная траектория готова",
        body="Откройте раздел «Моя траектория» в личном кабинете.",
        link_url="/internships/trajectory",
    )
    _safe_send(lambda: tmpl.send_trajectory_ready(student_email, student_name))
