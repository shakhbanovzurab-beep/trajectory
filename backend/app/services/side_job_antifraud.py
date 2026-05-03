"""Antifraud heuristics for side-jobs.

Recomputes `SideJob.risk_score` (0..100) from cheap signals:
- shared IP between employer and any active assignee/applicant
- slim student account (created very recently)
- application burst (many submissions in a short time window)
- shared device fingerprint between parties

Run after applications.apply / submissions.finalize / side_jobs.create.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.side_job import SideJob
from app.models.side_job_assignment import SideJobApplication
from app.models.side_job_submission import SideJobSubmission
from app.models.user import User

_SLIM_HOURS = 48
_BURST_WINDOW_SEC = 60
_BURST_THRESHOLD = 4

_SHARED_IP_W = 40
_SHARED_FP_W = 40
_SLIM_W = 25
_BURST_W = 25


async def _employer_signals(db: AsyncSession, job: SideJob) -> tuple[set[str], set[str]]:
    rows = await db.execute(
        select(SideJobSubmission.ip, SideJobSubmission.device_fingerprint).where(
            SideJobSubmission.student_id == job.employer_id,
        ).limit(50)
    )
    ips: set[str] = set()
    fps: set[str] = set()
    for ip, fp in rows.all():
        if ip:
            ips.add(str(ip))
        if fp:
            fps.add(fp)
    return ips, fps


async def _student_ips(db: AsyncSession, job_id: str) -> tuple[set[str], set[str]]:
    rows = await db.execute(
        select(SideJobApplication.ip, SideJobApplication.device_fingerprint).where(
            SideJobApplication.side_job_id == job_id,
        )
    )
    ips: set[str] = set()
    fps: set[str] = set()
    for ip, fp in rows.all():
        if ip:
            ips.add(str(ip))
        if fp:
            fps.add(fp)
    return ips, fps


async def _slim_account_score(db: AsyncSession, job_id: str) -> int:
    rows = await db.execute(
        select(SideJobApplication.student_id).where(
            SideJobApplication.side_job_id == job_id,
        )
    )
    cutoff = datetime.now(timezone.utc) - timedelta(hours=_SLIM_HOURS)
    for student_id, in rows.all():
        user = await db.get(User, student_id)
        created = getattr(user, "created_at", None) if user else None
        if created and created > cutoff:
            return _SLIM_W
    return 0


async def _burst_score(db: AsyncSession, job_id: str) -> int:
    cutoff = datetime.now(timezone.utc) - timedelta(seconds=_BURST_WINDOW_SEC)
    rows = await db.execute(
        select(SideJobApplication.id).where(
            SideJobApplication.side_job_id == job_id,
            SideJobApplication.applied_at >= cutoff,
        )
    )
    return _BURST_W if len(list(rows.scalars())) >= _BURST_THRESHOLD else 0


async def recompute(db: AsyncSession, job: SideJob) -> int:
    """Recompute and assign risk_score to the job. Returns the new score (0..100)."""
    student_ips, student_fps = await _student_ips(db, job.id)
    emp_ips, emp_fps = await _employer_signals(db, job)
    score = 0
    if emp_ips & student_ips:
        score += _SHARED_IP_W
    if emp_fps & student_fps:
        score += _SHARED_FP_W
    score += await _slim_account_score(db, job.id)
    score += await _burst_score(db, job.id)
    score = min(100, score)
    job.risk_score = score
    return score
