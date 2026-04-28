"""ARQ tasks for the Phase 4 interview workflow.

Reminder jobs are self-guarding: if the invitation was cancelled or already
reminded (``reminder_state`` ahead of the lead we were queued for), we no-op.
Avoids duplicate emails when the scheduler retries a job or when an admin
manually re-queues a reminder.
"""

from __future__ import annotations

import logging
from datetime import datetime, timedelta, timezone

from sqlalchemy import select

from app.database import async_session
from app.models.company_profile import CompanyProfile
from app.models.interview_invitation import InterviewInvitation
from app.models.user import User
from app.models.vacancy import Vacancy
from app.services.notifications import dispatcher as notifications_dispatcher

logger = logging.getLogger(__name__)


async def send_reminder_job(
    ctx: dict,
    invitation_id: int,
    lead_seconds: int,
) -> dict:
    """Fire a reminder template ``lead_seconds`` before the interview starts."""
    async with async_session() as db:
        invitation = await _load_invitation(db, invitation_id)
        if invitation is None or _should_skip(invitation, lead_seconds):
            return {"sent": False, "reason": "skipped"}
        context = await _build_reminder_context(db, invitation, lead_seconds)
        if context is None:
            return {"sent": False, "reason": "context missing"}
        count = await notifications_dispatcher.dispatch(
            db,
            event_type="interview.reminder",
            company_id=context["company_id"],
            template="interview_reminder",
            context=context,
        )
        _advance_state(invitation, lead_seconds)
        await db.commit()
    return {"sent": True, "channels": count}


async def cascade_cancel_job(ctx: dict, invitation_id: int, reason: str) -> dict:
    """Worker-side cancellation path — kicked off when an HTTP handler can't block."""
    from app.services import interview_workflow_service

    async with async_session() as db:
        await interview_workflow_service.cancel(
            db, invitation_id=invitation_id, reason=reason,
        )
    return {"cancelled": True, "invitation_id": invitation_id}


def _should_skip(invitation: InterviewInvitation, lead_seconds: int) -> bool:
    if invitation.cancelled_at is not None:
        return True
    if invitation.status != "scheduled":
        return True
    if invitation.scheduled_at is None:
        return True
    now = datetime.now(timezone.utc)
    start = invitation.scheduled_at
    start_aware = start if start.tzinfo else start.replace(tzinfo=timezone.utc)
    if now >= start_aware:
        return True
    already_sent = {
        24 * 3600: "sent_24h",
        3600: "sent_1h",
    }.get(lead_seconds)
    return invitation.reminder_state == "complete" or (
        already_sent is not None and invitation.reminder_state == already_sent
    )


def _advance_state(invitation: InterviewInvitation, lead_seconds: int) -> None:
    invitation.reminder_state = {
        24 * 3600: "sent_24h",
        3600: "sent_1h",
    }.get(lead_seconds, invitation.reminder_state)


async def _load_invitation(db, invitation_id: int) -> InterviewInvitation | None:
    result = await db.execute(
        select(InterviewInvitation).where(InterviewInvitation.id == invitation_id),
    )
    return result.scalar_one_or_none()


async def _build_reminder_context(
    db, invitation: InterviewInvitation, lead_seconds: int,
) -> dict | None:
    candidate = await _load_user(db, invitation.candidate_id)
    employer = await _load_user(db, invitation.employer_id)
    if candidate is None or employer is None:
        return None
    vacancy = await _load_vacancy(db, invitation.vacancy_id)
    company = await _load_company(db, invitation.employer_id)
    return {
        "candidate_name": candidate.name or candidate.email,
        "candidate_email": candidate.email,
        "organizer_email": employer.email,
        "vacancy_title": vacancy.title if vacancy else "вакансия",
        "meeting_join_url": invitation.video_join_url or "",
        "company_name": (company.company_name if company else None) or "Trajectory",
        "company_id": company.id if company else 0,
        "lead_human": _format_lead(lead_seconds),
        "timezone": "UTC",
        "start_at_human": _format_start(invitation.scheduled_at),
    }


def _format_lead(seconds: int) -> str:
    td = timedelta(seconds=seconds)
    if td.total_seconds() >= 3600 * 24:
        return f"{int(td.total_seconds() // (3600 * 24))} д."
    return f"{int(td.total_seconds() // 3600)} ч."


def _format_start(dt) -> str:  # noqa: ANN001
    if dt is None:
        return ""
    aware = dt if getattr(dt, "tzinfo", None) else dt.replace(tzinfo=timezone.utc)
    return aware.strftime("%d.%m.%Y %H:%M UTC")


async def _load_user(db, user_id: str) -> User | None:
    result = await db.execute(select(User).where(User.id == user_id))
    return result.scalar_one_or_none()


async def _load_vacancy(db, vacancy_id: str) -> Vacancy | None:
    result = await db.execute(select(Vacancy).where(Vacancy.id == vacancy_id))
    return result.scalar_one_or_none()


async def _load_company(db, user_id: str) -> CompanyProfile | None:
    result = await db.execute(
        select(CompanyProfile).where(CompanyProfile.user_id == user_id),
    )
    return result.scalar_one_or_none()
