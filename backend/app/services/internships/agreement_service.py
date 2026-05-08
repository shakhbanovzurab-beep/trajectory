"""Internship agreement queries and lifecycle helpers."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.internship import InternshipAgreement, InternshipHandshake
from app.models.user import User


async def get_or_404(db: AsyncSession, agreement_id: str) -> InternshipAgreement:
    ag = await db.get(InternshipAgreement, agreement_id)
    if ag is None:
        raise HTTPException(404, "Соглашение не найдено")
    return ag


def assert_visibility(ag: InternshipAgreement, user: User) -> None:
    if user.id not in (ag.student_id, ag.company_user_id):
        raise HTTPException(403, "Нет доступа к соглашению")


async def list_for_user(
    db: AsyncSession, *, user: User, period_id: str | None = None,
) -> list[InternshipAgreement]:
    field = (
        InternshipAgreement.company_user_id if user.is_employer
        else InternshipAgreement.student_id
    )
    stmt = select(InternshipAgreement).where(field == user.id)
    if period_id:
        stmt = stmt.where(InternshipAgreement.period_id == period_id)
    stmt = stmt.order_by(InternshipAgreement.created_at.desc())
    rows = await db.execute(stmt)
    return list(rows.scalars())


async def list_due_completion(db: AsyncSession) -> list[InternshipAgreement]:
    """Active agreements whose ends_at has elapsed."""
    now = datetime.now(timezone.utc)
    rows = await db.execute(
        select(InternshipAgreement).where(
            InternshipAgreement.status == "active",
            InternshipAgreement.ends_at <= now,
        )
    )
    return list(rows.scalars())


async def mark_completed(db: AsyncSession, ag: InternshipAgreement) -> None:
    if ag.status != "active":
        return
    ag.status = "completed"
    ag.completed_at = datetime.now(timezone.utc)
    ag.updated_at = ag.completed_at


async def activate_when_both_signed(db: AsyncSession, ag: InternshipAgreement) -> bool:
    rows = await db.execute(
        select(InternshipHandshake.party).where(
            InternshipHandshake.agreement_id == ag.id,
        )
    )
    parties = {p for p, in rows.all()}
    if {"student", "company"} <= parties and ag.status == "pending_signatures":
        ag.status = "active"
        ag.updated_at = datetime.now(timezone.utc)
        return True
    return False


async def get_handshakes(db: AsyncSession, agreement_id: str) -> list[InternshipHandshake]:
    rows = await db.execute(
        select(InternshipHandshake).where(
            InternshipHandshake.agreement_id == agreement_id,
        )
    )
    return list(rows.scalars())
