"""Side-job submissions — drafts, finalize, score, award winners, request revision."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Request
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.side_job import SideJob
from app.models.side_job_submission import SideJobSubmission
from app.models.user import User
from app.schemas.side_job import (
    AttachmentOut,
    SubmissionAward,
    SubmissionDraft,
    SubmissionFinalize,
    SubmissionOut,
    SubmissionRevisionRequest,
    SubmissionScore,
)
from app.services import s3_service
from app.services import side_job_service as job_svc
from app.services import side_job_submission_service as sub_svc
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/side-jobs", tags=["side-job-submissions"])


def _attachment_out(att) -> AttachmentOut:
    """Serialize an attachment with a short-lived presigned download URL."""
    out = AttachmentOut.model_validate(att)
    try:
        out.url = s3_service.generate_public_url(att.s3_key)
    except Exception:  # noqa: BLE001 — keep listing usable even if presign fails
        out.url = None
    return out


def _client_ip(request: Request) -> str | None:
    if request.client:
        return request.client.host
    return None


def _fingerprint(request: Request) -> str | None:
    return request.headers.get("x-device-fingerprint")


async def _student_or_403(
    db: AsyncSession, job: SideJob, user: User
) -> None:
    """Allow employer/admin or any active assignee/invited student to submit."""
    if user.id == job.employer_id or getattr(user, "is_admin", False):
        return
    if await job_svc.is_assignee(db, job.id, user.id):
        return
    if await job_svc.has_active_invite(db, job.id, user.id):
        return
    if job.assigned_student_id == user.id:
        return
    job_svc.assert_participant(
        job, user.id, getattr(user, "is_admin", False)
    )


@router.post(
    "/{job_id}/submissions/draft", response_model=SubmissionOut, status_code=201
)
async def save_draft(
    request: Request,
    job_id: str,
    body: SubmissionDraft,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJobSubmission:
    job = await job_svc.get_job_or_404(db, job_id)
    await _student_or_403(db, job, user)
    sub = await sub_svc.save_draft(
        db,
        job=job,
        student_id=user.id,
        summary=body.summary,
        time_spent_minutes=body.time_spent_minutes,
        attachments=body.attachments,
        ip=_client_ip(request),
        fingerprint=_fingerprint(request),
    )
    await db.commit()
    await db.refresh(sub)
    return sub


@router.post(
    "/{job_id}/submissions/finalize", response_model=SubmissionOut, status_code=201
)
async def finalize_submission(
    request: Request,
    job_id: str,
    body: SubmissionFinalize,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJobSubmission:
    job = await job_svc.get_job_or_404(db, job_id)
    await _student_or_403(db, job, user)
    sub = await sub_svc.finalize(
        db,
        job=job,
        student_id=user.id,
        summary=body.summary,
        time_spent_minutes=body.time_spent_minutes,
        attachments=body.attachments,
        ip=_client_ip(request),
        fingerprint=_fingerprint(request),
    )
    await db.commit()
    await db.refresh(sub)
    return sub


@router.get("/{job_id}/submissions", response_model=list[SubmissionOut])
async def list_submissions(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[SideJobSubmission]:
    job = await job_svc.get_job_or_404(db, job_id)
    invited = await job_svc.has_active_invite(db, job_id, user.id)
    assignee = await job_svc.is_assignee(db, job_id, user.id)
    job_svc.assert_participant(
        job, user.id, getattr(user, "is_admin", False), invited=invited, assignee=assignee
    )
    only_final = job.employer_id != user.id and not getattr(user, "is_admin", False)
    return await sub_svc.list_for_job(db, job_id, only_final=only_final)


@router.get(
    "/{job_id}/submissions/{sub_id}/attachments", response_model=list[AttachmentOut]
)
async def list_submission_attachments(
    job_id: str,
    sub_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[object]:
    job = await job_svc.get_job_or_404(db, job_id)
    invited = await job_svc.has_active_invite(db, job_id, user.id)
    assignee = await job_svc.is_assignee(db, job_id, user.id)
    job_svc.assert_participant(
        job, user.id, getattr(user, "is_admin", False), invited=invited, assignee=assignee
    )
    attachments = await sub_svc.list_attachments(db, sub_id)
    return [_attachment_out(a) for a in attachments]


@router.post("/{job_id}/submissions/{sub_id}/score", response_model=SubmissionOut)
async def score_submission(
    job_id: str,
    sub_id: int,
    body: SubmissionScore,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJobSubmission:
    job = await job_svc.get_job_or_404(db, job_id)
    job_svc.assert_employer(job, user.id, getattr(user, "is_admin", False))
    sub = await sub_svc.get_or_404(db, sub_id)
    await sub_svc.score(db, submission=sub, value=body.score)
    await db.commit()
    await db.refresh(sub)
    return sub


@router.post("/{job_id}/submissions/{sub_id}/award", response_model=SubmissionOut)
async def award_submission(
    job_id: str,
    sub_id: int,
    body: SubmissionAward,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJobSubmission:
    job = await job_svc.get_job_or_404(db, job_id)
    job_svc.assert_employer(job, user.id, getattr(user, "is_admin", False))
    sub = await sub_svc.get_or_404(db, sub_id)
    await sub_svc.award(db, job=job, submission=sub, amount=body.award_amount)
    await db.commit()
    await db.refresh(sub)
    return sub


@router.post(
    "/{job_id}/submissions/{sub_id}/revision-request", response_model=SubmissionOut
)
async def revision_request(
    job_id: str,
    sub_id: int,
    body: SubmissionRevisionRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJobSubmission:
    job = await job_svc.get_job_or_404(db, job_id)
    job_svc.assert_employer(job, user.id, getattr(user, "is_admin", False))
    sub = await sub_svc.get_or_404(db, sub_id)
    await sub_svc.request_revision(db, job=job, submission=sub, note=body.note)
    await db.commit()
    await db.refresh(sub)
    return sub
