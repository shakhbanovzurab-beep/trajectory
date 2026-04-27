"""Per-step progress, XP rollup, streak update, and course-completion check."""

from __future__ import annotations

import secrets
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import HTTPException
from sqlalchemy import func as sa_func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.lms import (
    LMSCertificate, LMSCourse, LMSEnrollment, LMSEvent,
    LMSLesson, LMSModule, LMSProgress, LMSStep, LMSUserStats,
)


def _now_naive_utc() -> datetime:
    return datetime.now(timezone.utc).replace(tzinfo=None)


async def get_step_or_404(db: AsyncSession, step_id: int) -> LMSStep:
    r = await db.execute(select(LMSStep).where(LMSStep.id == step_id))
    step = r.scalar_one_or_none()
    if not step:
        raise HTTPException(status_code=404, detail="Шаг не найден")
    return step


async def _course_id_for_step(db: AsyncSession, step: LMSStep) -> int:
    r = await db.execute(
        select(LMSModule.course_id)
        .join(LMSLesson, LMSLesson.module_id == LMSModule.id)
        .where(LMSLesson.id == step.lesson_id),
    )
    course_id = r.scalar_one_or_none()
    if course_id is None:
        raise HTTPException(status_code=500, detail="Повреждённая иерархия курса")
    return int(course_id)


async def _require_enrollment(
    db: AsyncSession, user_id: str, course_id: int,
) -> LMSEnrollment:
    r = await db.execute(
        select(LMSEnrollment).where(
            LMSEnrollment.user_id == user_id,
            LMSEnrollment.course_id == course_id,
        ),
    )
    enrollment = r.scalar_one_or_none()
    if not enrollment:
        raise HTTPException(status_code=403, detail="Сначала запишитесь на курс")
    return enrollment


async def _get_or_create_progress(
    db: AsyncSession, enrollment_id: int, step_id: int,
) -> LMSProgress:
    r = await db.execute(
        select(LMSProgress).where(
            LMSProgress.enrollment_id == enrollment_id,
            LMSProgress.step_id == step_id,
        ),
    )
    progress = r.scalar_one_or_none()
    if progress:
        return progress
    # Race-safe insert: two concurrent progress saves on the same step would
    # both see "no row" and try to INSERT — the second hits uq_lms_progress.
    # Rollback + re-select the winning row.
    progress = LMSProgress(
        enrollment_id=enrollment_id, step_id=step_id,
        state="in_progress", started_at=_now_naive_utc(),
    )
    db.add(progress)
    try:
        await db.flush()
    except IntegrityError:
        await db.rollback()
        r = await db.execute(
            select(LMSProgress).where(
                LMSProgress.enrollment_id == enrollment_id,
                LMSProgress.step_id == step_id,
            ),
        )
        existing = r.scalar_one_or_none()
        if existing is None:
            raise
        return existing
    return progress


def _apply_state_transition(
    progress: LMSProgress, new_state: str, score: int | None, data: dict[str, Any],
) -> bool:
    """Apply state change. Returns True if transitioned to 'completed' this call."""
    was_completed = progress.state == "completed"
    now = _now_naive_utc()
    progress.state = new_state
    if score is not None:
        progress.score = score
    if data:
        progress.data = {**(progress.data or {}), **data}
    progress.attempts = (progress.attempts or 0) + 1
    if progress.started_at is None:
        progress.started_at = now
    if new_state == "completed" and not was_completed:
        progress.completed_at = now
        return True
    return False


async def _update_user_stats(
    db: AsyncSession, user_id: str, xp_gain: int,
) -> None:
    r = await db.execute(
        select(LMSUserStats).where(LMSUserStats.user_id == user_id),
    )
    stats = r.scalar_one_or_none()
    today = _now_naive_utc().replace(hour=0, minute=0, second=0, microsecond=0)
    if stats is None:
        stats = LMSUserStats(
            user_id=user_id, total_xp=xp_gain,
            current_streak_days=1, longest_streak_days=1,
            last_activity_date=today,
        )
        db.add(stats)
        return
    stats.total_xp = (stats.total_xp or 0) + xp_gain
    last = stats.last_activity_date
    if last is None:
        stats.current_streak_days = 1
    else:
        last_day = last.replace(hour=0, minute=0, second=0, microsecond=0)
        delta = (today - last_day).days
        if delta == 0:
            pass
        elif delta == 1:
            stats.current_streak_days = (stats.current_streak_days or 0) + 1
        else:
            stats.current_streak_days = 1
    stats.longest_streak_days = max(
        stats.longest_streak_days or 0, stats.current_streak_days or 0,
    )
    stats.last_activity_date = today


async def _log_event(
    db: AsyncSession, user_id: str, event_type: str,
    entity_type: str, entity_id: int, meta: dict[str, Any] | None = None,
) -> None:
    db.add(LMSEvent(
        user_id=user_id, event_type=event_type,
        entity_type=entity_type, entity_id=entity_id,
        meta=meta or {},
    ))


async def _check_course_completion(
    db: AsyncSession, enrollment: LMSEnrollment, course_id: int,
) -> bool:
    total_r = await db.execute(
        select(sa_func.count(LMSStep.id))
        .join(LMSLesson, LMSStep.lesson_id == LMSLesson.id)
        .join(LMSModule, LMSLesson.module_id == LMSModule.id)
        .where(LMSModule.course_id == course_id),
    )
    total = int(total_r.scalar_one() or 0)
    if total == 0:
        return False
    done_r = await db.execute(
        select(sa_func.count(LMSProgress.id)).where(
            LMSProgress.enrollment_id == enrollment.id,
            LMSProgress.state == "completed",
        ),
    )
    done = int(done_r.scalar_one() or 0)
    if done < total:
        return False
    if enrollment.status != "completed":
        enrollment.status = "completed"
        enrollment.completed_at = _now_naive_utc()
    return True


async def _issue_certificate(
    db: AsyncSession, user_id: str, course: LMSCourse,
) -> LMSCertificate:
    r = await db.execute(
        select(LMSCertificate).where(
            LMSCertificate.user_id == user_id,
            LMSCertificate.course_id == course.id,
        ),
    )
    cert = r.scalar_one_or_none()
    if cert:
        return cert
    cert = LMSCertificate(
        user_id=user_id, course_id=course.id,
        certificate_code=secrets.token_urlsafe(16),
    )
    db.add(cert)
    await db.flush()
    return cert


async def record_progress(
    db: AsyncSession,
    user_id: str,
    step_id: int,
    state: str,
    score: int | None,
    data: dict[str, Any],
) -> dict[str, Any]:
    step = await get_step_or_404(db, step_id)
    course_id = await _course_id_for_step(db, step)
    enrollment = await _require_enrollment(db, user_id, course_id)
    progress = await _get_or_create_progress(db, enrollment.id, step.id)
    just_completed = _apply_state_transition(progress, state, score, data)
    xp_gain = step.xp_reward if just_completed else 0
    if xp_gain:
        await _update_user_stats(db, user_id, xp_gain)
        await _log_event(
            db, user_id, "step_completed",
            "step", step.id, {"xp": xp_gain, "course_id": course_id},
        )
    cert_code: str | None = None
    if just_completed:
        course_r = await db.execute(select(LMSCourse).where(LMSCourse.id == course_id))
        course = course_r.scalar_one()
        finished = await _check_course_completion(db, enrollment, course_id)
        if finished:
            cert = await _issue_certificate(db, user_id, course)
            cert_code = cert.certificate_code
            await _log_event(db, user_id, "course_completed", "course", course.id)
    await db.commit()
    return {
        "state": progress.state,
        "score": progress.score,
        "attempts": progress.attempts,
        "xp_gain": xp_gain,
        "certificate_code": cert_code,
    }


async def get_user_stats(db: AsyncSession, user_id: str) -> dict[str, Any]:
    r = await db.execute(
        select(LMSUserStats).where(LMSUserStats.user_id == user_id),
    )
    stats = r.scalar_one_or_none()
    if not stats:
        return {
            "total_xp": 0, "current_streak_days": 0,
            "longest_streak_days": 0, "last_activity_date": None,
        }
    return {
        "total_xp": stats.total_xp,
        "current_streak_days": stats.current_streak_days,
        "longest_streak_days": stats.longest_streak_days,
        "last_activity_date": stats.last_activity_date,
    }


async def user_certificates(db: AsyncSession, user_id: str) -> list[dict[str, Any]]:
    rows = await db.execute(
        select(LMSCertificate, LMSCourse)
        .join(LMSCourse, LMSCourse.id == LMSCertificate.course_id)
        .where(LMSCertificate.user_id == user_id)
        .order_by(LMSCertificate.issued_at.desc()),
    )
    out: list[dict[str, Any]] = []
    for cert, course in rows.all():
        out.append({
            "id": cert.id,
            "course_id": course.id,
            "course_title": course.title,
            "certificate_code": cert.certificate_code,
            "issued_at": cert.issued_at,
            "verify_url": f"/learn/certificate/{cert.certificate_code}",
        })
    return out


def _sla_deadline_default() -> datetime:
    return _now_naive_utc() + timedelta(hours=48)


__all__ = ["_now_naive_utc"]  # re-export for peer services
