"""Admin endpoints for internship periods (CRUD)."""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.internship import InternshipPeriod
from app.models.user import User
from app.schemas.internship import PeriodCreate, PeriodOut, PeriodUpdate
from app.services.auth_service import get_current_user
from app.services.internships import (
    notification_service as notif,
    period_service,
)

router = APIRouter(prefix="/admin/internships", tags=["internship-admin"])

_PRE_START_THRESHOLD_DAYS = 7


def _require_admin(user: User) -> None:
    if not user.is_admin:
        raise HTTPException(403, "Только администратор")


@router.get("/periods", response_model=list[PeriodOut])
async def list_periods(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[PeriodOut]:
    _require_admin(user)
    periods = await period_service.list_all(db)
    return [PeriodOut.model_validate(p) for p in periods]


@router.post("/periods", response_model=PeriodOut, status_code=201)
async def create_period(
    body: PeriodCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PeriodOut:
    _require_admin(user)
    period = await period_service.create(
        db,
        name=body.name,
        starts_at=body.starts_at,
        ends_at=body.ends_at,
        status=body.status,
        admin_id=user.id,
    )
    await db.commit()
    await db.refresh(period)
    await _maybe_announce(db, period)
    return PeriodOut.model_validate(period)


@router.patch("/periods/{period_id}", response_model=PeriodOut)
async def update_period(
    period_id: str,
    body: PeriodUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> PeriodOut:
    _require_admin(user)
    period = await period_service.get_or_404(db, period_id)
    await period_service.update(
        db, period,
        name=body.name,
        starts_at=body.starts_at,
        ends_at=body.ends_at,
        status=body.status,
    )
    await db.commit()
    await db.refresh(period)
    await _maybe_announce(db, period)
    return PeriodOut.model_validate(period)


@router.delete("/periods/{period_id}", status_code=204)
async def delete_period(
    period_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    _require_admin(user)
    period = await period_service.get_or_404(db, period_id)
    await period_service.delete(db, period)
    await db.commit()


async def _maybe_announce(db: AsyncSession, period: InternshipPeriod) -> None:
    """If period is active and starts within 7 days, broadcast pre-start notice once."""
    if period.status != "active":
        return
    if period.pre_start_notified_at is not None:
        return
    now = datetime.now(timezone.utc)
    threshold = now + timedelta(days=_PRE_START_THRESHOLD_DAYS)
    if period.starts_at > threshold or period.starts_at <= now:
        return
    starts_label = period.starts_at.strftime("%d.%m.%Y")
    students = await _users(db, employer=False)
    companies = await _users(db, employer=True)
    for student in students:
        await notif.notify_pre_start_student(
            db,
            student_id=student.id,
            student_email=student.email,
            student_name=student.name,
            period_name=period.name,
            starts_at=starts_label,
        )
    for company in companies:
        await notif.notify_pre_start_company(
            db,
            company_user_id=company.id,
            company_email=company.email,
            company_name=company.name,
            period_name=period.name,
            starts_at=starts_label,
        )
    period.pre_start_notified_at = now
    await db.commit()


async def _users(db: AsyncSession, *, employer: bool) -> list[User]:
    stmt = select(User).where(
        User.is_blocked.is_(False),
        User.id.notlike("bot:%"),
        ~User.email.endswith("@system.local"),
    )
    if employer:
        stmt = stmt.where(User.is_employer.is_(True))
    else:
        stmt = stmt.where(User.is_employer.is_(False), User.is_admin.is_(False))
    rows = await db.execute(stmt)
    return list(rows.scalars())
