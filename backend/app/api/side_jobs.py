"""Side-jobs CRUD + lifecycle transitions + invitations + ratings (v2)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.side_job import SideJob, SideJobInvitation
from app.models.side_job_assignment import SideJobAssignee
from app.models.user import User
from app.schemas.side_job import (
    AcceptOptions,
    BulkActionRequest,
    InvitationOut,
    OverdueActionRequest,
    RatingCreate,
    RatingOut,
    SideJobCreate,
    SideJobOut,
    SideJobUpdate,
    TransitionRequest,
)
from app.services import escrow_service, notification_service, push_service
from app.services import side_job_handshake_service as hs_svc
from app.services import side_job_rating_service as rating_svc
from app.services import side_job_service as svc
from app.services.auth_service import get_current_user
from app.services.email_service import send_side_job_invitation
from app.utils.rate_limit import limiter

router = APIRouter(prefix="/side-jobs", tags=["side-jobs"])


def _pending_inv_subquery(user_id: str):
    return (
        select(SideJobInvitation.side_job_id)
        .where(
            SideJobInvitation.student_id == user_id,
            SideJobInvitation.status == "pending",
        )
        .scalar_subquery()
    )


def _active_assignee_subquery(user_id: str):
    return (
        select(SideJobAssignee.side_job_id)
        .where(
            SideJobAssignee.student_id == user_id,
            SideJobAssignee.left_at.is_(None),
        )
        .scalar_subquery()
    )


async def _notify_named_invite(db: AsyncSession, job: SideJob, employer: User) -> None:
    if job.mode != "named":
        return
    inv = (
        await db.execute(
            select(SideJobInvitation).where(
                SideJobInvitation.side_job_id == job.id,
                SideJobInvitation.status == "pending",
            )
        )
    ).scalar_one_or_none()
    if not inv:
        return
    student = await db.get(User, inv.student_id)
    if not student:
        return
    send_side_job_invitation(
        student.email, student.name, employer.name, job.title, job.id
    )
    link = f"/side-jobs/{job.id}"
    await notification_service.create(
        db, user_id=student.id, kind="named_invite",
        title="Вам предложена подработка",
        body=f"«{job.title}» — {employer.name}", link_url=link,
    )
    await db.commit()
    from app.api.ws import broadcast_side_job_unread
    await broadcast_side_job_unread(student.id)
    await push_service.notify_user_push(
        student.id,
        title="Вам предложена подработка",
        body=job.title,
        url=link,
    )


def _open_visible_clause():
    return SideJob.mode.in_(["open", "broadcast"]) & SideJob.status.in_(["PUBLISHED", "MATCHING"])


def _build_student_filter(user_id: str):
    invited = _pending_inv_subquery(user_id)
    assignee = _active_assignee_subquery(user_id)
    return (
        (SideJob.assigned_student_id == user_id)
        | _open_visible_clause()
        | SideJob.id.in_(invited)
        | SideJob.id.in_(assignee)
    )


def _build_all_filter(user_id: str):
    invited = _pending_inv_subquery(user_id)
    assignee = _active_assignee_subquery(user_id)
    return (
        (SideJob.employer_id == user_id)
        | (SideJob.assigned_student_id == user_id)
        | _open_visible_clause()
        | SideJob.id.in_(invited)
        | SideJob.id.in_(assignee)
    )


@router.get("", response_model=list[SideJobOut])
async def list_jobs(
    role: str = Query("all", pattern="^(all|employer|student)$"),
    include_archived: bool = Query(False),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[SideJob]:
    stmt = select(SideJob)
    if role == "employer":
        stmt = stmt.where(SideJob.employer_id == user.id)
    elif role == "student":
        stmt = stmt.where(_build_student_filter(user.id))
        if not include_archived:
            stmt = stmt.where(SideJob.student_archived_at.is_(None))
    else:
        stmt = stmt.where(_build_all_filter(user.id))
    rows = await db.execute(stmt.order_by(SideJob.created_at.desc()))
    return list(rows.scalars())


@router.post("", response_model=SideJobOut, status_code=201)
@limiter.limit("30/hour")
async def create_job(
    request: Request,
    body: SideJobCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJobOut:
    job = await svc.create_side_job(db, user.id, body)
    await db.flush()
    published = await _fund_and_publish_on_create(db, job, user)
    payment_url = await escrow_service.latest_hold_payment_url(db, job.id) if published else None
    await db.commit()
    await db.refresh(job)
    if published:
        await _notify_named_invite(db, job, user)
    out = SideJobOut.model_validate(job)
    out.payment_url = payment_url
    return out


async def _fund_and_publish_on_create(db: AsyncSession, job: SideJob, employer: User) -> bool:
    """Named job with a budget: publish + escrow-hold + record employer НЭП (взнос = подпись)."""
    if job.mode != "named" or not job.total_budget:
        return False
    await svc.transition(db, job, "PUBLISHED")
    await hs_svc.record_employer_payment_signature(db, job, employer)
    return True


@router.get("/{job_id}", response_model=SideJobOut)
async def get_job(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJob:
    job = await svc.get_job_or_404(db, job_id)
    invited = await svc.has_active_invite(db, job_id, user.id)
    assignee = await svc.is_assignee(db, job_id, user.id)
    svc.assert_participant(
        job, user.id, getattr(user, "is_admin", False), invited=invited, assignee=assignee
    )
    return job


@router.patch("/{job_id}", response_model=SideJobOut)
async def update_job(
    job_id: str,
    body: SideJobUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJob:
    job = await svc.get_job_or_404(db, job_id)
    svc.assert_employer(job, user.id, getattr(user, "is_admin", False))
    await svc.update_side_job(db, job, body)
    await db.commit()
    await db.refresh(job)
    return job


@router.post("/{job_id}/transition", response_model=SideJobOut)
async def do_transition(
    job_id: str,
    body: TransitionRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJob:
    job = await svc.get_job_or_404(db, job_id)
    invited = await svc.has_active_invite(db, job_id, user.id)
    assignee = await svc.is_assignee(db, job_id, user.id)
    svc.assert_participant(
        job, user.id, getattr(user, "is_admin", False), invited=invited, assignee=assignee
    )
    await svc.transition(db, job, body.new_status)
    await db.commit()
    await db.refresh(job)
    if body.new_status == "PUBLISHED":
        await _notify_named_invite(db, job, user)
    return job


@router.post("/{job_id}/accept", response_model=SideJobOut)
async def accept_job(
    job_id: str,
    body: AcceptOptions,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJob:
    """Employer accept: settles payout (with optional late-delivery discount)."""
    job = await svc.get_job_or_404(db, job_id)
    svc.assert_employer(job, user.id, getattr(user, "is_admin", False))
    await svc.accept_with_options(
        db, job, discount_pct=body.discount_pct, new_deadline=body.new_deadline,
    )
    await db.commit()
    await db.refresh(job)
    return job


@router.post("/{job_id}/overdue-action", response_model=SideJobOut)
async def do_overdue_action(
    job_id: str,
    body: OverdueActionRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJob:
    job = await svc.get_job_or_404(db, job_id)
    svc.assert_employer(job, user.id, getattr(user, "is_admin", False))
    await svc.overdue_action(
        db, job,
        action=body.action,
        custom_discount_pct=body.custom_discount_pct,
        revision_note=body.revision_note,
        new_deadline=body.new_deadline,
    )
    await db.commit()
    await db.refresh(job)
    return job


@router.post("/{job_id}/student-archive", response_model=SideJobOut)
async def student_archive_job(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJob:
    job = await svc.get_job_or_404(db, job_id)
    assignee = await svc.is_assignee(db, job_id, user.id)
    if job.assigned_student_id != user.id and not assignee:
        raise HTTPException(403, "Архивировать может только исполнитель")
    await svc.student_archive(db, job, archived=True)
    await db.commit()
    await db.refresh(job)
    return job


@router.post("/{job_id}/student-unarchive", response_model=SideJobOut)
async def student_unarchive_job(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJob:
    job = await svc.get_job_or_404(db, job_id)
    assignee = await svc.is_assignee(db, job_id, user.id)
    if job.assigned_student_id != user.id and not assignee:
        raise HTTPException(403, "Архивировать может только исполнитель")
    await svc.student_archive(db, job, archived=False)
    await db.commit()
    await db.refresh(job)
    return job


@router.delete("/{job_id}", status_code=204)
async def delete_job(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    job = await svc.get_job_or_404(db, job_id)
    svc.assert_employer(job, user.id, getattr(user, "is_admin", False))
    if job.status != "DRAFT":
        raise HTTPException(400, "Удалять можно только черновик")
    await db.delete(job)
    await db.commit()


async def _bulk_one(
    db: AsyncSession, job_id: str, action: str, user: User
) -> tuple[bool, str | None, SideJob | None]:
    try:
        job = await svc.get_job_or_404(db, job_id)
        svc.assert_employer(job, user.id, getattr(user, "is_admin", False))
        if action == "delete":
            if job.status != "DRAFT":
                return False, f"{job_id}: только DRAFT можно удалить", None
            await db.delete(job)
            return True, None, None
        new_status = "CANCELLED" if action == "cancel" else "PUBLISHED"
        await svc.transition(db, job, new_status)
        return True, None, (job if action == "publish" else None)
    except HTTPException as exc:
        return False, f"{job_id}: {exc.detail}", None


@router.post("/bulk", response_model=dict)
async def bulk_action(
    body: BulkActionRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    processed, errors, published = 0, [], []
    for jid in body.ids:
        ok, err, pub = await _bulk_one(db, jid, body.action, user)
        if ok:
            processed += 1
            if pub is not None:
                published.append(pub)
        elif err:
            errors.append(err)
    await db.commit()
    for j in published:
        await _notify_named_invite(db, j, user)
    return {"processed": processed, "errors": errors}


@router.get("/{job_id}/invitations", response_model=list[InvitationOut])
async def get_invitations(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[SideJobInvitation]:
    job = await svc.get_job_or_404(db, job_id)
    svc.assert_employer(job, user.id, getattr(user, "is_admin", False))
    rows = await db.execute(
        select(SideJobInvitation).where(SideJobInvitation.side_job_id == job_id)
    )
    return list(rows.scalars())


@router.post("/{job_id}/invitations/respond", response_model=InvitationOut)
async def respond_to_invitation(
    job_id: str,
    accept: bool = Query(...),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJobInvitation:
    inv = await svc.respond_invitation(db, job_id, user.id, accept)
    await db.commit()
    await db.refresh(inv)
    return inv


@router.get("/{job_id}/invitations/mine", response_model=InvitationOut | None)
async def my_invitation(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> SideJobInvitation | None:
    return (
        await db.execute(
            select(SideJobInvitation).where(
                SideJobInvitation.side_job_id == job_id,
                SideJobInvitation.student_id == user.id,
            )
        )
    ).scalar_one_or_none()


@router.post("/{job_id}/ratings", response_model=RatingOut, status_code=201)
async def rate_job(
    job_id: str,
    body: RatingCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> object:
    job = await svc.get_job_or_404(db, job_id)
    if body.ratee_id == user.id:
        raise HTTPException(400, "Нельзя оценивать самого себя")
    rating = await rating_svc.submit_rating(db, job, user.id, body)
    await db.commit()
    await db.refresh(rating)
    return rating


@router.get("/{job_id}/ratings", response_model=list[RatingOut])
async def get_job_ratings(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[object]:
    job = await svc.get_job_or_404(db, job_id)
    invited = await svc.has_active_invite(db, job_id, user.id)
    assignee = await svc.is_assignee(db, job_id, user.id)
    svc.assert_participant(
        job, user.id, getattr(user, "is_admin", False), invited=invited, assignee=assignee
    )
    return await rating_svc.get_ratings(db, job_id)
