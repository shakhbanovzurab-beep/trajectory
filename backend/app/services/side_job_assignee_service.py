"""Side-job assignees — group composition and individual assignment."""

from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.side_job_assignment import SideJobAssignee


async def list_members(db: AsyncSession, job_id: str) -> list[SideJobAssignee]:
    rows = await db.execute(
        select(SideJobAssignee)
        .where(SideJobAssignee.side_job_id == job_id, SideJobAssignee.left_at.is_(None))
        .order_by(SideJobAssignee.joined_at.asc())
    )
    return list(rows.scalars())


async def add_member(
    db: AsyncSession,
    *,
    job_id: str,
    student_id: str,
    role: str | None = None,
    share_pct: Decimal | None = None,
) -> SideJobAssignee:
    existing = (
        await db.execute(
            select(SideJobAssignee).where(
                SideJobAssignee.side_job_id == job_id,
                SideJobAssignee.student_id == student_id,
            )
        )
    ).scalar_one_or_none()
    if existing and existing.left_at is None:
        raise HTTPException(409, "Участник уже добавлен")
    if existing:
        existing.left_at = None
        existing.role = role
        existing.share_pct = share_pct
        existing.joined_at = datetime.now(timezone.utc)
        return existing
    member = SideJobAssignee(
        side_job_id=job_id,
        student_id=student_id,
        role=role,
        share_pct=share_pct,
    )
    db.add(member)
    return member


async def remove_member(db: AsyncSession, *, job_id: str, student_id: str) -> None:
    member = await _get_active_member(db, job_id, student_id)
    member.left_at = datetime.now(timezone.utc)


async def update_member(
    db: AsyncSession,
    *,
    job_id: str,
    student_id: str,
    role: str | None,
    share_pct: Decimal | None,
) -> SideJobAssignee:
    member = await _get_active_member(db, job_id, student_id)
    if role is not None:
        member.role = role
    if share_pct is not None:
        member.share_pct = share_pct
    return member


async def is_active(db: AsyncSession, job_id: str, student_id: str) -> bool:
    row = (
        await db.execute(
            select(SideJobAssignee).where(
                SideJobAssignee.side_job_id == job_id,
                SideJobAssignee.student_id == student_id,
                SideJobAssignee.left_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    return row is not None


async def _get_active_member(
    db: AsyncSession, job_id: str, student_id: str
) -> SideJobAssignee:
    member = (
        await db.execute(
            select(SideJobAssignee).where(
                SideJobAssignee.side_job_id == job_id,
                SideJobAssignee.student_id == student_id,
                SideJobAssignee.left_at.is_(None),
            )
        )
    ).scalar_one_or_none()
    if not member:
        raise HTTPException(404, "Участник не найден")
    return member
