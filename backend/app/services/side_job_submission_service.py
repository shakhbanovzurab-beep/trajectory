"""Side-job submissions — drafts, finalize, score, award winners, request revision."""

from __future__ import annotations

from datetime import datetime, timezone
from decimal import Decimal

from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.side_job import SideJob
from app.models.side_job_submission import SideJobAttachment, SideJobSubmission
from app.schemas.side_job import SubmissionAttachmentIn
from app.services import side_job_events, side_job_state as state
from app.services import side_job_templates as templates


async def _next_version(db: AsyncSession, job_id: str, student_id: str) -> int:
    rows = await db.execute(
        select(SideJobSubmission).where(
            SideJobSubmission.side_job_id == job_id,
            SideJobSubmission.student_id == student_id,
        )
    )
    return len(list(rows.scalars())) + 1


async def _create_with_attachments(
    db: AsyncSession,
    *,
    job: SideJob,
    student_id: str,
    summary: str | None,
    time_spent_minutes: int | None,
    attachments: list[SubmissionAttachmentIn],
    is_final: bool,
    ip: str | None,
    fingerprint: str | None,
) -> SideJobSubmission:
    version = await _next_version(db, job.id, student_id)
    submission = SideJobSubmission(
        side_job_id=job.id,
        student_id=student_id,
        version=version,
        summary=summary,
        time_spent_minutes=time_spent_minutes,
        is_final=is_final,
        submitted_at=datetime.now(timezone.utc) if is_final else None,
        ip=ip,
        device_fingerprint=fingerprint,
    )
    db.add(submission)
    await db.flush()
    for att in attachments:
        db.add(_make_attachment(job.id, submission.id, student_id, att))
    return submission


def _make_attachment(
    job_id: str,
    submission_id: int,
    uploaded_by: str,
    att: SubmissionAttachmentIn,
) -> SideJobAttachment:
    return SideJobAttachment(
        submission_id=submission_id,
        side_job_id=job_id,
        s3_key=att.s3_key,
        filename=att.filename,
        kind=att.kind,
        mime=att.mime,
        size_bytes=att.size_bytes,
        sha256=att.sha256,
        exif=att.exif,
        geo=att.geo,
        uploaded_by=uploaded_by,
    )


async def save_draft(
    db: AsyncSession,
    *,
    job: SideJob,
    student_id: str,
    summary: str | None,
    time_spent_minutes: int | None,
    attachments: list[SubmissionAttachmentIn],
    ip: str | None = None,
    fingerprint: str | None = None,
) -> SideJobSubmission:
    if not state.can_submit(job.status):
        raise HTTPException(400, "Сейчас задача не принимает работы")
    return await _create_with_attachments(
        db,
        job=job,
        student_id=student_id,
        summary=summary,
        time_spent_minutes=time_spent_minutes,
        attachments=attachments,
        is_final=False,
        ip=ip,
        fingerprint=fingerprint,
    )


async def finalize(
    db: AsyncSession,
    *,
    job: SideJob,
    student_id: str,
    summary: str | None,
    time_spent_minutes: int | None,
    attachments: list[SubmissionAttachmentIn],
    ip: str | None = None,
    fingerprint: str | None = None,
) -> SideJobSubmission:
    if not state.can_submit(job.status):
        raise HTTPException(400, "Сейчас задача не принимает финальные работы")
    templates.validate_submission(
        job.template,
        attachments=[a.model_dump() for a in attachments],
        summary=summary,
    )
    submission = await _create_with_attachments(
        db,
        job=job,
        student_id=student_id,
        summary=summary,
        time_spent_minutes=time_spent_minutes,
        attachments=attachments,
        is_final=True,
        ip=ip,
        fingerprint=fingerprint,
    )
    _auto_advance_to_review(job)
    await side_job_events.emit(
        db,
        job=job,
        kind="submission_received",
        user_ids=[job.employer_id],
        title=f"Сдана работа · {job.title[:60]}",
        body=summary,
    )
    return submission


def _auto_advance_to_review(job: SideJob) -> None:
    """After student submits the final, push the job through SUBMITTED → REVIEW
    so the employer immediately sees the «Принять / На доработку» action."""
    now = datetime.now(timezone.utc)
    if job.status in {"IN_PROGRESS", "REVISION"}:
        job.status = "SUBMITTED"
        job.updated_at = now
    if job.status == "SUBMITTED":
        job.status = "REVIEW"
        job.updated_at = now


async def list_for_job(
    db: AsyncSession, job_id: str, *, only_final: bool = False
) -> list[SideJobSubmission]:
    stmt = select(SideJobSubmission).where(SideJobSubmission.side_job_id == job_id)
    if only_final:
        stmt = stmt.where(SideJobSubmission.is_final.is_(True))
    stmt = stmt.order_by(SideJobSubmission.created_at.asc())
    rows = await db.execute(stmt)
    return list(rows.scalars())


async def list_attachments(
    db: AsyncSession, submission_id: int
) -> list[SideJobAttachment]:
    rows = await db.execute(
        select(SideJobAttachment).where(SideJobAttachment.submission_id == submission_id)
    )
    return list(rows.scalars())


async def get_or_404(db: AsyncSession, sub_id: int) -> SideJobSubmission:
    sub = (
        await db.execute(select(SideJobSubmission).where(SideJobSubmission.id == sub_id))
    ).scalar_one_or_none()
    if not sub:
        raise HTTPException(404, "Сдача не найдена")
    return sub


async def score(db: AsyncSession, *, submission: SideJobSubmission, value: int) -> None:
    if not submission.is_final:
        raise HTTPException(400, "Нельзя оценивать черновик")
    submission.score = value


async def award(
    db: AsyncSession,
    *,
    job: SideJob,
    submission: SideJobSubmission,
    amount: Decimal,
) -> None:
    if not submission.is_final:
        raise HTTPException(400, "Награждать можно только финальную сдачу")
    submission.is_winner = True
    submission.award_amount = amount
    submission.awarded_at = datetime.now(timezone.utc)
    await side_job_events.emit(
        db,
        job=job,
        kind="winner_announced",
        user_ids=[submission.student_id],
        title=f"Победитель конкурса · {job.title[:60]}",
        body=f"Награда: {amount} {job.currency}",
    )


async def request_revision(
    db: AsyncSession,
    *,
    job: SideJob,
    submission: SideJobSubmission,
    note: str,
) -> None:
    if not submission.is_final:
        raise HTTPException(400, "Можно запросить правки только по финальной сдаче")
    submission.revision_note = note
    await side_job_events.emit(
        db,
        job=job,
        kind="revision_requested",
        user_ids=[submission.student_id],
        title=f"Запрошены правки · {job.title[:60]}",
        body=note,
    )
