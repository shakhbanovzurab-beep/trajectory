"""Internship application lifecycle — submit, withdraw, accept, reject."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.internship import (
    InternshipAgreement,
    InternshipApplication,
    InternshipPeriod,
)
from app.models.user import User

DIRECTION_STUDENT = "student_apply"
DIRECTION_COMPANY = "company_invite"
_ALLOWED_DIRECTIONS = {DIRECTION_STUDENT, DIRECTION_COMPANY}


async def submit(
    db: AsyncSession,
    *,
    period: InternshipPeriod,
    actor: User,
    counterparty_id: str,
    direction: str,
    cover_note: str | None,
    payment_kind: str,
    payment_amount: Decimal | None,
    ip: str | None,
    user_agent: str | None,
) -> InternshipApplication:
    _require_period_active(period)
    _require_direction(direction)
    student_id, company_user_id = _resolve_pair(actor, counterparty_id, direction)
    await _ensure_no_active_block(db, period.id, student_id)
    existing = await _find_existing(db, period.id, student_id, company_user_id, direction)
    if existing and existing.status == "pending":
        raise HTTPException(409, "Заявка уже подана")
    app = InternshipApplication(
        id=str(uuid.uuid4()),
        period_id=period.id,
        student_id=student_id,
        company_user_id=company_user_id,
        direction=direction,
        cover_note=cover_note,
        payment_kind=payment_kind,
        payment_amount=payment_amount,
        status="pending",
        ip=ip,
        user_agent=user_agent,
    )
    db.add(app)
    await db.flush()
    return app


async def withdraw(db: AsyncSession, app: InternshipApplication, actor: User) -> None:
    _require_actor_is_initiator(app, actor)
    if app.status != "pending":
        raise HTTPException(409, "Заявку нельзя отозвать в текущем статусе")
    app.status = "withdrawn"
    app.reviewed_at = datetime.now(timezone.utc)


async def accept(
    db: AsyncSession,
    app: InternshipApplication,
    actor: User,
    *,
    period: InternshipPeriod,
) -> InternshipAgreement:
    _require_actor_is_recipient(app, actor)
    if app.status != "pending":
        raise HTTPException(409, "Заявку нельзя принять в текущем статусе")
    await _ensure_no_active_block(db, period.id, app.student_id)
    app.status = "accepted"
    app.reviewed_at = datetime.now(timezone.utc)
    agreement = InternshipAgreement(
        id=str(uuid.uuid4()),
        period_id=period.id,
        application_id=app.id,
        student_id=app.student_id,
        company_user_id=app.company_user_id,
        payment_kind=app.payment_kind,
        payment_amount=app.payment_amount,
        currency=app.currency,
        terms={"cover_note": app.cover_note} if app.cover_note else {},
        status="pending_signatures",
        starts_at=period.starts_at,
        ends_at=period.ends_at,
    )
    db.add(agreement)
    await db.flush()
    return agreement


async def reject(
    db: AsyncSession,
    app: InternshipApplication,
    actor: User,
    *,
    rejection_reason: str,
) -> None:
    _require_actor_is_recipient(app, actor)
    if app.status != "pending":
        raise HTTPException(409, "Заявку нельзя отклонить в текущем статусе")
    if not rejection_reason.strip():
        raise HTTPException(400, "Причина отказа обязательна")
    app.status = "rejected"
    app.rejection_reason = rejection_reason.strip()
    app.reviewed_at = datetime.now(timezone.utc)


async def auto_reject_other_pending(
    db: AsyncSession,
    *,
    period_id: str,
    student_id: str,
    keep_application_id: str,
) -> int:
    """When a student locks into one agreement, decline the rest."""
    now = datetime.now(timezone.utc)
    stmt = (
        update(InternshipApplication)
        .where(
            InternshipApplication.period_id == period_id,
            InternshipApplication.student_id == student_id,
            InternshipApplication.status == "pending",
            InternshipApplication.id != keep_application_id,
        )
        .values(
            status="auto_rejected",
            rejection_reason="Студент закреплён за другой компанией в этом периоде",
            reviewed_at=now,
        )
    )
    result = await db.execute(stmt)
    return int(result.rowcount or 0)


async def list_for_user(
    db: AsyncSession, *, user: User, period_id: str | None = None,
) -> list[InternshipApplication]:
    field = (
        InternshipApplication.company_user_id if user.is_employer
        else InternshipApplication.student_id
    )
    stmt = select(InternshipApplication).where(field == user.id)
    if period_id:
        stmt = stmt.where(InternshipApplication.period_id == period_id)
    stmt = stmt.order_by(InternshipApplication.applied_at.desc())
    rows = await db.execute(stmt)
    return list(rows.scalars())


async def get_or_404(db: AsyncSession, application_id: str) -> InternshipApplication:
    app = await db.get(InternshipApplication, application_id)
    if app is None:
        raise HTTPException(404, "Заявка не найдена")
    return app


def assert_visibility(app: InternshipApplication, user: User) -> None:
    if user.id not in (app.student_id, app.company_user_id):
        raise HTTPException(403, "Нет доступа к заявке")


def _require_period_active(period: InternshipPeriod) -> None:
    if period.status != "active":
        raise HTTPException(409, "Период стажировок не активен")


def _require_direction(direction: str) -> None:
    if direction not in _ALLOWED_DIRECTIONS:
        raise HTTPException(400, "Недопустимое направление заявки")


def _resolve_pair(actor: User, counterparty_id: str, direction: str) -> tuple[str, str]:
    if direction == DIRECTION_STUDENT:
        if actor.is_employer:
            raise HTTPException(403, "Только студент может подать заявку")
        return actor.id, counterparty_id
    if not actor.is_employer:
        raise HTTPException(403, "Только компания может пригласить студента")
    return counterparty_id, actor.id


_BLOCKING_STATUSES = (
    "pending_signatures",
    "active",
    "completed",
)


async def _ensure_no_active_block(
    db: AsyncSession, period_id: str, student_id: str,
) -> None:
    rows = await db.execute(
        select(InternshipAgreement).where(
            InternshipAgreement.period_id == period_id,
            InternshipAgreement.student_id == student_id,
            InternshipAgreement.status.in_(_BLOCKING_STATUSES),
        ).limit(1)
    )
    if rows.scalar_one_or_none() is not None:
        raise HTTPException(
            409, "У студента уже есть стажировка в этом периоде",
        )


async def _find_existing(
    db: AsyncSession,
    period_id: str,
    student_id: str,
    company_user_id: str,
    direction: str,
) -> InternshipApplication | None:
    rows = await db.execute(
        select(InternshipApplication).where(
            InternshipApplication.period_id == period_id,
            InternshipApplication.student_id == student_id,
            InternshipApplication.company_user_id == company_user_id,
            InternshipApplication.direction == direction,
        )
    )
    return rows.scalar_one_or_none()


def _require_actor_is_initiator(app: InternshipApplication, actor: User) -> None:
    initiator_id = (
        app.student_id if app.direction == DIRECTION_STUDENT else app.company_user_id
    )
    if actor.id != initiator_id:
        raise HTTPException(403, "Только инициатор может отозвать заявку")


def _require_actor_is_recipient(app: InternshipApplication, actor: User) -> None:
    recipient_id = (
        app.company_user_id if app.direction == DIRECTION_STUDENT else app.student_id
    )
    if actor.id != recipient_id:
        raise HTTPException(403, "Только получатель заявки может на неё отвечать")
