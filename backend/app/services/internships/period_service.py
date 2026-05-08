"""Internship period management — admin CRUD and active-period lookup."""

from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.internship import InternshipPeriod

_ALLOWED_STATUS = {"draft", "active", "closed"}


async def create(
    db: AsyncSession,
    *,
    name: str,
    starts_at: datetime,
    ends_at: datetime,
    status: str,
    admin_id: str,
) -> InternshipPeriod:
    _validate_dates(starts_at, ends_at)
    _validate_status(status)
    period = InternshipPeriod(
        id=str(uuid.uuid4()),
        name=name,
        starts_at=starts_at,
        ends_at=ends_at,
        status=status,
        created_by_admin_id=admin_id,
    )
    db.add(period)
    await db.flush()
    return period


async def update(
    db: AsyncSession,
    period: InternshipPeriod,
    *,
    name: str | None = None,
    starts_at: datetime | None = None,
    ends_at: datetime | None = None,
    status: str | None = None,
) -> InternshipPeriod:
    if name is not None:
        period.name = name
    if starts_at is not None:
        period.starts_at = starts_at
    if ends_at is not None:
        period.ends_at = ends_at
    if status is not None:
        _validate_status(status)
        period.status = status
    _validate_dates(period.starts_at, period.ends_at)
    period.updated_at = datetime.now(timezone.utc)
    return period


async def delete(db: AsyncSession, period: InternshipPeriod) -> None:
    await db.delete(period)


async def get_or_404(db: AsyncSession, period_id: str) -> InternshipPeriod:
    period = await db.get(InternshipPeriod, period_id)
    if period is None:
        raise HTTPException(404, "Период не найден")
    return period


async def list_all(db: AsyncSession) -> list[InternshipPeriod]:
    rows = await db.execute(
        select(InternshipPeriod).order_by(InternshipPeriod.starts_at.desc())
    )
    return list(rows.scalars())


async def get_current_active(db: AsyncSession) -> InternshipPeriod | None:
    """Return the active period whose window contains now()."""
    now = datetime.now(timezone.utc)
    rows = await db.execute(
        select(InternshipPeriod).where(
            InternshipPeriod.status == "active",
            InternshipPeriod.starts_at <= now,
            InternshipPeriod.ends_at >= now,
        ).order_by(InternshipPeriod.starts_at.desc()).limit(1)
    )
    return rows.scalar_one_or_none()


async def get_upcoming_active(db: AsyncSession) -> InternshipPeriod | None:
    """Return the active period that has not started yet (used by hub when not yet open)."""
    now = datetime.now(timezone.utc)
    rows = await db.execute(
        select(InternshipPeriod).where(
            InternshipPeriod.status == "active",
            InternshipPeriod.starts_at > now,
        ).order_by(InternshipPeriod.starts_at.asc()).limit(1)
    )
    return rows.scalar_one_or_none()


def _validate_dates(starts_at: datetime, ends_at: datetime) -> None:
    if ends_at <= starts_at:
        raise HTTPException(400, "Дата окончания должна быть позже даты начала")


def _validate_status(status: str) -> None:
    if status not in _ALLOWED_STATUS:
        raise HTTPException(400, f"Недопустимый статус периода: {status}")
