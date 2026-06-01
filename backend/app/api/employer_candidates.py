import logging
from datetime import date

from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, Field
from sqlalchemy import select, func
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.models.vacancy import Vacancy
from app.utils.sql import escape_like
from app.models.company_profile import CompanyProfile
from app.models.construction_student_profile import ConstructionStudentProfile
from app.models.interview_invitation import InterviewInvitation
from app.models.resume_view import ResumeView
from app.services.auth_service import get_employer_user
from app.services.company_member_service import resolve_owner_id
from app.services import side_job_rating_service as rating_svc
from app.schemas.employer import (
    InterviewInvitationCreate,
    InterviewInvitationSchema,
    CandidatePreviewSchema,
    CandidateDetailSchema,
    ConstructionProfilePublic,
    SideJobReputationReview,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/employer", tags=["employer"])


# ── Helpers ──────────────────────────────────────────────────────


async def _record_resume_view(
    db: AsyncSession, candidate_id: str, employer: User,
) -> None:
    """Record that an employer viewed a candidate's profile (max 1/day)."""
    today = date.today()
    existing = await db.execute(
        select(ResumeView.id).where(
            ResumeView.employer_id == employer.id,
            ResumeView.candidate_id == candidate_id,
            func.date(ResumeView.created_at) == today,
        )
    )
    if existing.scalar_one_or_none():
        return
    company_name = None
    profile_row = await db.execute(
        select(CompanyProfile.company_name)
        .where(CompanyProfile.user_id == employer.id)
    )
    company_name = profile_row.scalar_one_or_none()
    view = ResumeView(
        candidate_id=candidate_id,
        employer_id=employer.id,
        company_name=company_name or employer.name or "Unknown",
    )
    db.add(view)
    await db.commit()


# ── Candidates ───────────────────────────────────────────────────


@router.get("/candidates", response_model=list[CandidatePreviewSchema])
async def get_candidates(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    search: str = "",
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    query = select(User).where(
        User.is_employer == False,
        User.is_admin == False,
        User.is_verified == True,
        User.onboarding.isnot(None),
    )
    if search:
        query = query.where((User.name.ilike(f"%{escape_like(search)}%")) | (User.job_title.ilike(f"%{escape_like(search)}%")))

    query = query.order_by(User.created_at.desc()).offset((page - 1) * limit).limit(limit)
    result = await db.execute(query)
    candidates = result.scalars().all()

    ratings = await rating_svc.students_rating_summary(db, [c.id for c in candidates])
    previews = []
    for candidate in candidates:
        onboarding = candidate.onboarding or {}
        skills = onboarding.get("skills", [])
        experience_level = onboarding.get("experience_level")
        goals = onboarding.get("goals", [])
        rep = ratings.get(candidate.id, {})
        previews.append(
            CandidatePreviewSchema(
                id=candidate.id,
                name=candidate.name,
                username=candidate.username,
                job_title=candidate.job_title,
                location=candidate.location,
                skills=skills if isinstance(skills, list) else [],
                experience_level=experience_level,
                has_resume=bool(candidate.resume_s3_key or candidate.resume_data),
                desired_direction=onboarding.get("desired_direction"),
                salary_expectation=onboarding.get("salary_expectation"),
                goals=goals if isinstance(goals, list) else [],
                side_job_rating_avg=rep.get("avg"),
                side_job_rating_count=rep.get("count", 0),
            )
        )
    return previews


def _as_list(value: object) -> list[str]:
    return [str(v) for v in value] if isinstance(value, list) else []


async def _load_construction_public(
    db: AsyncSession, candidate_id: str,
) -> ConstructionProfilePublic | None:
    """Build the public slice of a candidate's construction profile, if any."""
    profile = await db.get(ConstructionStudentProfile, candidate_id)
    if profile is None:
        return None
    return ConstructionProfilePublic(
        target_roles=_as_list(profile.target_roles),
        about_me=profile.about_me,
        specialized_skills=_as_list(profile.specialized_skills),
        soft_skills=_as_list(profile.soft_skills),
        languages=_as_list(profile.languages),
        work_format=_as_list(profile.work_format),
        weekly_load=profile.weekly_load,
        pay_expectation=profile.pay_expectation,
    )


@router.get("/candidates/{candidate_id}", response_model=CandidateDetailSchema)
async def get_candidate_detail(
    candidate_id: str,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(User).where(User.id == candidate_id))
    candidate = result.scalar_one_or_none()
    if not candidate:
        raise HTTPException(status_code=404, detail="Candidate not found")

    await _record_resume_view(db, candidate_id, user)

    onboarding = candidate.onboarding or {}
    construction = await _load_construction_public(db, candidate_id)
    reputation = await rating_svc.student_reputation(db, candidate_id)
    return CandidateDetailSchema(
        id=candidate.id,
        name=candidate.name,
        username=candidate.username,
        job_title=candidate.job_title,
        location=candidate.location,
        skills=onboarding.get("skills", []) if isinstance(onboarding.get("skills"), list) else [],
        experience_level=onboarding.get("experience_level"),
        has_resume=bool(candidate.resume_s3_key or candidate.resume_data),
        resume_text=candidate.resume_text,
        resume_filename=candidate.resume_filename,
        avatar_url=candidate.avatar_url,
        desired_direction=onboarding.get("desired_direction"),
        salary_expectation=onboarding.get("salary_expectation"),
        goals=onboarding.get("goals", []) if isinstance(onboarding.get("goals"), list) else [],
        course=candidate.course,
        university=candidate.university,
        github=candidate.github,
        linkedin=candidate.linkedin,
        construction=construction,
        side_job_rating_avg=reputation["avg"],
        side_job_rating_count=reputation["count"],
        side_job_reviews=[SideJobReputationReview(**r) for r in reputation["recent"]],
    )


@router.get("/candidates/{candidate_id}/resume")
async def download_candidate_resume(
    candidate_id: str,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    """Download the original resume file of a candidate."""
    import asyncio
    from urllib.parse import quote
    from fastapi.responses import Response
    from app.services import s3_service

    result = await db.execute(select(User).where(User.id == candidate_id))
    candidate = result.scalar_one_or_none()
    if not candidate:
        raise HTTPException(status_code=404, detail="Candidate not found")

    filename = candidate.resume_filename or "resume"
    content_type = candidate.resume_content_type or "application/octet-stream"

    if candidate.resume_s3_key:
        try:
            loop = asyncio.get_event_loop()
            content, s3_ct = await loop.run_in_executor(None, s3_service.download_resume, candidate.resume_s3_key)
            return Response(
                content=content,
                media_type=s3_ct or content_type,
                headers={"Content-Disposition": f"inline; filename*=UTF-8''{quote(filename)}"},
            )
        except Exception as e:
            logger.exception("Failed to download resume from S3 for candidate %s", candidate_id)
            raise HTTPException(status_code=500, detail=f"Failed to download resume: {str(e)}")

    if not candidate.resume_data:
        raise HTTPException(status_code=404, detail="No resume file available")

    import base64 as b64mod

    content = b64mod.b64decode(candidate.resume_data)

    return Response(
        content=content,
        media_type=content_type,
        headers={
            "Content-Disposition": f"inline; filename*=UTF-8''{quote(filename)}",
        },
    )


# ── Invitations ──────────────────────────────────────────────────


@router.post("/invitations", response_model=InterviewInvitationSchema)
async def create_invitation(
    data: InterviewInvitationCreate,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    owner_id = await resolve_owner_id(db, user)
    vacancy_result = await db.execute(
        select(Vacancy).where(Vacancy.id == data.vacancy_id, Vacancy.created_by == owner_id)
    )
    if not vacancy_result.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Vacancy not found or not yours")

    candidate_result = await db.execute(select(User).where(User.id == data.candidate_id))
    if not candidate_result.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Candidate not found")

    invitation = InterviewInvitation(
        employer_id=owner_id,
        candidate_id=data.candidate_id,
        vacancy_id=data.vacancy_id,
        message=data.message,
    )
    db.add(invitation)
    await db.commit()
    await db.refresh(invitation)

    vacancy_r = await db.execute(select(Vacancy.title).where(Vacancy.id == data.vacancy_id))
    vacancy_title = vacancy_r.scalar_one_or_none()
    company_r = await db.execute(select(CompanyProfile.company_name).where(CompanyProfile.user_id == owner_id))
    company_name = company_r.scalar_one_or_none()
    from app.api.ws import manager

    await manager.send_to_user(
        data.candidate_id,
        {
            "type": "new_invitation",
            "invitation_id": invitation.id,
            "initiated_by": "employer",
            "vacancy_title": vacancy_title,
            "company_name": company_name or user.name,
        },
    )

    import asyncio  # noqa: PLC0415

    from app.services.push_service import notify_user_push  # noqa: PLC0415

    asyncio.create_task(notify_user_push(
        data.candidate_id,
        title="Новое приглашение",
        body=f"{company_name or user.name}: {vacancy_title or 'вакансия'}",
        url="/invitations",
    ))

    return InterviewInvitationSchema(
        id=invitation.id,
        employer_id=invitation.employer_id,
        candidate_id=invitation.candidate_id,
        vacancy_id=invitation.vacancy_id,
        message=invitation.message,
        status=invitation.status,
        created_at=invitation.created_at.isoformat() if invitation.created_at else None,
    )


@router.get("/invitations")
async def get_employer_invitations(
    page: int = Query(1, ge=1),
    limit: int = Query(20, ge=1, le=100),
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    owner_id = await resolve_owner_id(db, user)
    query = (
        select(InterviewInvitation)
        .where(InterviewInvitation.employer_id == owner_id)
        .order_by(InterviewInvitation.created_at.desc())
        .offset((page - 1) * limit)
        .limit(limit)
    )
    result = await db.execute(query)
    invitations = result.scalars().all()

    items = []
    for inv in invitations:
        vacancy_r = await db.execute(select(Vacancy.title).where(Vacancy.id == inv.vacancy_id))
        candidate_r = await db.execute(select(User.name).where(User.id == inv.candidate_id))
        items.append(
            InterviewInvitationSchema(
                id=inv.id,
                employer_id=inv.employer_id,
                candidate_id=inv.candidate_id,
                vacancy_id=inv.vacancy_id,
                message=inv.message,
                status=inv.status,
                initiated_by=getattr(inv, "initiated_by", "employer"),
                created_at=inv.created_at.isoformat() if inv.created_at else None,
                vacancy_title=vacancy_r.scalar_one_or_none(),
                candidate_name=candidate_r.scalar_one_or_none(),
            )
        )
    return items


@router.put("/invitations/{invitation_id}/accept")
async def employer_accept_invitation(
    invitation_id: int,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    owner_id = await resolve_owner_id(db, user)
    result = await db.execute(
        select(InterviewInvitation).where(
            InterviewInvitation.id == invitation_id,
            InterviewInvitation.employer_id == owner_id,
        )
    )
    invitation = result.scalar_one_or_none()
    if not invitation:
        raise HTTPException(status_code=404, detail="Invitation not found")
    if invitation.status != "pending":
        raise HTTPException(status_code=400, detail="Already processed")
    invitation.status = "accepted"
    await db.commit()
    from app.api.ws import notify_invitation_update

    await notify_invitation_update(invitation.id, "accepted", invitation.employer_id, invitation.candidate_id)
    return {"status": "accepted"}


@router.put("/invitations/{invitation_id}/decline")
async def employer_decline_invitation(
    invitation_id: int,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    owner_id = await resolve_owner_id(db, user)
    result = await db.execute(
        select(InterviewInvitation).where(
            InterviewInvitation.id == invitation_id,
            InterviewInvitation.employer_id == owner_id,
        )
    )
    invitation = result.scalar_one_or_none()
    if not invitation:
        raise HTTPException(status_code=404, detail="Invitation not found")
    if invitation.status != "pending":
        raise HTTPException(status_code=400, detail="Already processed")
    invitation.status = "declined"
    await db.commit()
    from app.api.ws import notify_invitation_update

    await notify_invitation_update(invitation.id, "declined", invitation.employer_id, invitation.candidate_id)
    return {"status": "declined"}


@router.delete("/invitations/{invitation_id}")
async def delete_invitation(
    invitation_id: int,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    owner_id = await resolve_owner_id(db, user)
    result = await db.execute(
        select(InterviewInvitation).where(
            InterviewInvitation.id == invitation_id,
            InterviewInvitation.employer_id == owner_id,
        )
    )
    invitation = result.scalar_one_or_none()
    if not invitation:
        raise HTTPException(status_code=404, detail="Invitation not found")

    await db.delete(invitation)
    await db.commit()
    return {"ok": True}


# ── Outcome status updates (Phase 1) ────────────────────────────────


class _OutcomeStatusBody(BaseModel):
    event: str = Field(
        ..., pattern=r"^(hired|rejected_by_employer|offer_sent|interview_scheduled|interview_completed)$",
    )


@router.post("/invitations/{invitation_id}/outcome")
async def record_invitation_outcome(
    invitation_id: int,
    data: _OutcomeStatusBody,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    """Employer records a lifecycle outcome event for a candidate.

    Allowed events: ``hired``, ``rejected_by_employer``, ``offer_sent``,
    ``interview_scheduled``, ``interview_completed``.
    """
    owner_id = await resolve_owner_id(db, user)
    result = await db.execute(
        select(InterviewInvitation).where(
            InterviewInvitation.id == invitation_id,
            InterviewInvitation.employer_id == owner_id,
        )
    )
    invitation = result.scalar_one_or_none()
    if not invitation:
        raise HTTPException(status_code=404, detail="Invitation not found")

    from app.services.outcome_capture_service import record_outcome
    await record_outcome(
        db, invitation.candidate_id, invitation.vacancy_id,
        data.event, "employer",
    )
    await db.commit()
    return {"ok": True, "event": data.event}


# ── Messages ─────────────────────────────────────────────────────


@router.get("/invitations/{invitation_id}/messages")
async def get_invitation_messages(
    invitation_id: int,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    owner_id = await resolve_owner_id(db, user)
    inv = await db.execute(
        select(InterviewInvitation).where(
            InterviewInvitation.id == invitation_id,
            InterviewInvitation.employer_id == owner_id,
        )
    )
    if not inv.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Invitation not found")

    from app.models.interview_invitation import Message

    result = await db.execute(
        select(Message).where(Message.invitation_id == invitation_id).order_by(Message.created_at.asc())
    )
    messages = result.scalars().all()

    for msg in messages:
        if msg.sender_id != user.id and not msg.is_read:
            msg.is_read = True
    await db.commit()

    items = []
    for msg in messages:
        sender = await db.execute(select(User.name).where(User.id == msg.sender_id))
        items.append(
            {
                "id": msg.id,
                "sender_id": msg.sender_id,
                "sender_name": sender.scalar_one_or_none(),
                "text": msg.text,
                "is_read": msg.is_read,
                "is_mine": msg.sender_id == user.id,
                "created_at": msg.created_at.isoformat() if msg.created_at else None,
            }
        )
    return items


class _SendMessageBody(BaseModel):
    text: str = Field(min_length=1, max_length=10000)


@router.post("/invitations/{invitation_id}/messages")
async def send_message_employer(
    invitation_id: int,
    data: _SendMessageBody,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    owner_id = await resolve_owner_id(db, user)
    inv_r = await db.execute(
        select(InterviewInvitation).where(
            InterviewInvitation.id == invitation_id,
            InterviewInvitation.employer_id == owner_id,
        )
    )
    invitation = inv_r.scalar_one_or_none()
    if not invitation:
        raise HTTPException(status_code=404, detail="Invitation not found")
    if invitation.status not in ("accepted", "pending"):
        raise HTTPException(status_code=400, detail="Cannot message on declined invitation")

    text = data.text.strip()
    if not text:
        raise HTTPException(status_code=400, detail="Message text required")

    from app.models.interview_invitation import Message

    msg = Message(invitation_id=invitation_id, sender_id=user.id, text=text)
    db.add(msg)
    await db.commit()
    await db.refresh(msg)

    from app.api.ws import manager

    receiver_id = invitation.candidate_id
    await manager.send_to_user(
        receiver_id,
        {
            "type": "new_message",
            "invitation_id": invitation_id,
            "message": {
                "id": msg.id,
                "sender_id": user.id,
                "sender_name": user.name,
                "text": msg.text,
                "is_read": False,
                "is_mine": False,
                "created_at": msg.created_at.isoformat() if msg.created_at else None,
            },
        },
    )

    return {
        "id": msg.id,
        "sender_id": msg.sender_id,
        "sender_name": user.name,
        "text": msg.text,
        "is_mine": True,
        "created_at": msg.created_at.isoformat() if msg.created_at else None,
    }


# ── Dashboard ────────────────────────────────────────────────────


@router.get("/dashboard")
async def get_employer_dashboard(
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    owner_id = await resolve_owner_id(db, user)
    total_vac = (
        await db.execute(select(func.count()).select_from(Vacancy).where(Vacancy.created_by == owner_id))
    ).scalar() or 0

    active_vac = (
        await db.execute(
            select(func.count()).select_from(Vacancy).where(Vacancy.created_by == owner_id, Vacancy.archived == False)
        )
    ).scalar() or 0

    inv_query = select(InterviewInvitation).where(InterviewInvitation.employer_id == owner_id)
    total_inv = (await db.execute(select(func.count()).select_from(inv_query.subquery()))).scalar() or 0

    pending_inv = (
        await db.execute(
            select(func.count())
            .select_from(InterviewInvitation)
            .where(InterviewInvitation.employer_id == owner_id, InterviewInvitation.status == "pending")
        )
    ).scalar() or 0

    accepted_inv = (
        await db.execute(
            select(func.count())
            .select_from(InterviewInvitation)
            .where(InterviewInvitation.employer_id == owner_id, InterviewInvitation.status == "accepted")
        )
    ).scalar() or 0

    declined_inv = (
        await db.execute(
            select(func.count())
            .select_from(InterviewInvitation)
            .where(InterviewInvitation.employer_id == owner_id, InterviewInvitation.status == "declined")
        )
    ).scalar() or 0

    return {
        "total_vacancies": total_vac,
        "active_vacancies": active_vac,
        "total_invitations": total_inv,
        "pending_invitations": pending_inv,
        "accepted_invitations": accepted_inv,
        "declined_invitations": declined_inv,
    }


# ── Global Search ─────────────────────────────────────────────────


@router.get("/search")
async def employer_global_search(
    q: str = Query(..., min_length=1, max_length=200),
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    """Search across employer's own vacancies and candidates."""
    query = q.strip().lower()
    owner_id = await resolve_owner_id(db, user)

    vac_r = await db.execute(
        select(Vacancy.id, Vacancy.title, Vacancy.company, Vacancy.archived)
        .where(Vacancy.created_by == owner_id, Vacancy.source == "employer", Vacancy.title.ilike(f"%{escape_like(query)}%"))
        .order_by(Vacancy.created_at.desc())
        .limit(5)
    )
    vacancies = [
        {"id": r.id, "title": r.title, "company": r.company, "archived": r.archived}
        for r in vac_r.fetchall()
    ]

    bare = query.lstrip("@")
    cand_r = await db.execute(
        select(User.id, User.name, User.job_title, User.avatar_url, User.username)
        .where(
            User.is_employer == False,
            User.is_admin == False,
            User.is_verified == True,
            User.onboarding.isnot(None),
            (User.name.ilike(f"%{escape_like(query)}%")) | (User.job_title.ilike(f"%{escape_like(query)}%")) | (User.username.ilike(f"%{escape_like(bare)}%")),
        )
        .order_by(User.name)
        .limit(5)
    )
    candidates = [
        {"id": r.id, "name": r.name, "job_title": r.job_title, "avatar_url": r.avatar_url, "username": r.username}
        for r in cand_r.fetchall()
    ]

    return {"vacancies": vacancies, "candidates": candidates}
