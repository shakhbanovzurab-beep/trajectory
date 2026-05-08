"""ARQ tasks for the internship lifecycle.

- ``internship_pre_start_reminder`` — fires once per period, ~7 days before start.
- ``internship_completion_sweeper`` — flips ``active → completed`` and fires review prompts.
- ``internship_match_recompute`` — nightly full recompute over active periods.
- ``generate_trajectory_job`` — produces the DeepSeek trajectory after company review.
"""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import async_session
from app.models.internship import InternshipAgreement, InternshipPeriod
from app.models.user import User
from app.services.internships import (
    agreement_service,
    matching_service,
    notification_service as notif,
    period_service,
    trajectory_service,
)

logger = logging.getLogger(__name__)

_PRE_START_DAYS = 7


async def internship_pre_start_reminder(ctx: dict) -> dict:
    """Notify all students and companies once when start is ~7 days away."""
    _ = ctx
    sent = 0
    async with async_session() as db:
        for period in await _periods_due_pre_start(db):
            sent += await _broadcast_pre_start(db, period)
            period.pre_start_notified_at = datetime.now(timezone.utc)
        await db.commit()
    return {"notified": sent}


async def internship_completion_sweeper(ctx: dict) -> dict:
    _ = ctx
    completed = 0
    async with async_session() as db:
        for ag in await agreement_service.list_due_completion(db):
            await agreement_service.mark_completed(db, ag)
            await _notify_completion(db, ag)
            completed += 1
        await db.commit()
    return {"completed": completed}


async def internship_match_recompute(ctx: dict) -> dict:
    _ = ctx
    total = 0
    async with async_session() as db:
        period = await period_service.get_current_active(db)
        if period is None:
            period = await period_service.get_upcoming_active(db)
        if period is not None:
            total = await matching_service.recompute_period(db, period_id=period.id)
            await db.commit()
    return {"computed_pairs": total}


async def generate_trajectory_job(ctx: dict, agreement_id: str) -> dict:
    _ = ctx
    async with async_session() as db:
        ag = await db.get(InternshipAgreement, agreement_id)
        if ag is None:
            return {"status": "missing"}
        record = await trajectory_service.generate(db, ag)
        await db.commit()
        if record.status == "generated":
            student = await db.get(User, ag.student_id)
            if student is not None:
                await notif.notify_trajectory_ready(
                    db,
                    student_id=student.id,
                    student_email=student.email,
                    student_name=student.name,
                )
                await db.commit()
        return {"status": record.status}


async def _periods_due_pre_start(db: AsyncSession) -> list[InternshipPeriod]:
    """Active periods whose start is within the next 7 days and not yet announced."""
    now = datetime.now(timezone.utc)
    threshold = now + timedelta(days=_PRE_START_DAYS)
    rows = await db.execute(
        select(InternshipPeriod).where(
            InternshipPeriod.status == "active",
            InternshipPeriod.starts_at <= threshold,
            InternshipPeriod.starts_at > now,
            InternshipPeriod.pre_start_notified_at.is_(None),
        )
    )
    return list(rows.scalars())


async def _broadcast_pre_start(db: AsyncSession, period: InternshipPeriod) -> int:
    starts_label = period.starts_at.strftime("%d.%m.%Y")
    students = await _list_users(db, employer=False)
    companies = await _list_users(db, employer=True)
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
    return len(students) + len(companies)


async def _list_users(db: AsyncSession, *, employer: bool) -> list[User]:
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


async def _notify_completion(db: AsyncSession, ag: InternshipAgreement) -> None:
    student = await db.get(User, ag.student_id)
    company = await db.get(User, ag.company_user_id)
    if student is None or company is None:
        return
    await notif.notify_completion_review_request(
        db,
        user_id=student.id,
        email=student.email,
        name=student.name,
        counterparty_name=company.name,
        agreement_id=ag.id,
    )
    await notif.notify_completion_review_request(
        db,
        user_id=company.id,
        email=company.email,
        name=company.name,
        counterparty_name=student.name,
        agreement_id=ag.id,
    )
