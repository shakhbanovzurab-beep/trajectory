"""Interview workflow v2 — one entry point for scheduling, cancelling, rescheduling.

Orchestrates the four subsystems Phase 4 wired up:
    conferencing_dispatcher → video link
    sync_orchestrator       → Trajectory CalendarEvent + external push
    notifications.dispatcher → Slack/Mattermost/Telegram/email fan-out
    workers.queue           → reminders (24h + 1h)

Every write path is idempotent: calling ``schedule`` on an invitation that
already has a ``calendar_event_id`` updates the existing event instead of
creating a duplicate.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from datetime import datetime, timedelta, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.calendar import CalendarEvent
from app.models.company_profile import CompanyProfile
from app.models.interview_invitation import InterviewInvitation
from app.models.user import User
from app.models.vacancy import Vacancy
from app.services import conferencing_dispatcher
from app.services.calendar.conflict_detector import ConflictRecord, find_conflicts
from app.services.conferencing.base import MeetingArtifact, MeetingRequest
from app.services.email.ics_builder import IcsRequest, build_cancel, build_invite
from app.services.notifications import dispatcher as notifications_dispatcher
from app.services.notifications.base import MessageAttachment
from app.workers.queue import enqueue

logger = logging.getLogger(__name__)

_REMINDER_24H = timedelta(hours=24)
_REMINDER_1H = timedelta(hours=1)


@dataclass(frozen=True)
class ScheduleResult:
    """Returned to callers — includes conflict warnings (non-fatal)."""

    invitation_id: int
    calendar_event_id: int
    meeting: MeetingArtifact
    conflicts: tuple[ConflictRecord, ...]


async def schedule(
    db: AsyncSession,
    *,
    invitation_id: int,
    start_at: datetime,
    end_at: datetime,
    preferred_provider: str | None = None,
) -> ScheduleResult:
    """Schedule or re-schedule an interview. Safe to retry."""
    invitation = await _load_invitation(db, invitation_id)
    conflicts = await find_conflicts(
        db,
        user_id=invitation.employer_id,
        start_at=start_at,
        end_at=end_at,
        exclude_event_id=invitation.calendar_event_id,
    )
    context = await _build_context(db, invitation, start_at, end_at)
    meeting = await conferencing_dispatcher.create_meeting(
        db,
        user_id=invitation.employer_id,
        preferred=preferred_provider,
        employer_default=context["employer_default_provider"],
        request=MeetingRequest(
            topic=f"{context['vacancy_title']} — {context['candidate_name']}",
            start_at=start_at,
            end_at=end_at,
            host_email=context["organizer_email"],
            attendees=context["attendee_emails"],
        ),
    )
    event = await _upsert_calendar_event(db, invitation, start_at, end_at, meeting)
    context["meeting_join_url"] = meeting.join_url
    await _persist_invitation(db, invitation, event, meeting, start_at, end_at)
    await _dispatch_invited(db, invitation, context, meeting, event)
    await _schedule_reminders(invitation.id, start_at)
    return ScheduleResult(
        invitation_id=invitation.id,
        calendar_event_id=event.id,
        meeting=meeting,
        conflicts=conflicts,
    )


async def cancel(
    db: AsyncSession, *, invitation_id: int, reason: str | None = None,
) -> None:
    """Mark the invitation cancelled and propagate to every subsystem."""
    invitation = await _load_invitation(db, invitation_id)
    if invitation.cancelled_at is not None:
        return
    await _cancel_calendar_event(db, invitation)
    await _cancel_meeting(db, invitation)
    context = await _build_context(
        db, invitation, invitation.scheduled_at, invitation.scheduled_end,
    )
    context["reason"] = reason or ""
    await _dispatch_cancelled(db, invitation, context)
    invitation.status = "cancelled"
    invitation.cancelled_at = datetime.now(timezone.utc)
    invitation.cancelled_reason = reason
    invitation.reminder_state = "complete"
    await db.commit()


async def _load_invitation(
    db: AsyncSession, invitation_id: int,
) -> InterviewInvitation:
    result = await db.execute(
        select(InterviewInvitation).where(InterviewInvitation.id == invitation_id),
    )
    invitation = result.scalar_one_or_none()
    if invitation is None:
        raise LookupError(f"InterviewInvitation {invitation_id} not found")
    return invitation


async def _build_context(
    db: AsyncSession,
    invitation: InterviewInvitation,
    start_at: datetime | None,
    end_at: datetime | None,
) -> dict:
    candidate = await _load_user(db, invitation.candidate_id)
    employer = await _load_user(db, invitation.employer_id)
    vacancy = await _load_vacancy(db, invitation.vacancy_id)
    company = await _load_company(db, invitation.employer_id)
    tz = "UTC"
    return {
        "candidate_name": candidate.name or candidate.email,
        "candidate_email": candidate.email,
        "organizer_email": employer.email,
        "employer_default_provider": _pick_default_conference(company),
        "vacancy_title": vacancy.title if vacancy else "вакансия",
        "company_name": (company.company_name if company else None) or "Trajectory",
        "company_id": company.id if company else 0,
        "start_at_human": _human_time(start_at),
        "end_at_human": _human_time(end_at),
        "timezone": tz,
        "attendee_emails": (candidate.email,) if candidate.email else (),
    }


async def _upsert_calendar_event(
    db: AsyncSession,
    invitation: InterviewInvitation,
    start_at: datetime,
    end_at: datetime,
    meeting: MeetingArtifact,
) -> CalendarEvent:
    if invitation.calendar_event_id is not None:
        result = await db.execute(
            select(CalendarEvent).where(CalendarEvent.id == invitation.calendar_event_id),
        )
        event = result.scalar_one_or_none()
        if event is not None:
            event.start_at = start_at
            event.end_at = end_at
            event.is_cancelled = False
            event.location = meeting.join_url
            event.meeting_room_id = meeting.meeting_id if meeting.provider == "livekit" else None
            await db.commit()
            return event
    event = CalendarEvent(
        owner_id=invitation.employer_id,
        title=f"Интервью — invitation #{invitation.id}",
        description=meeting.join_url,
        start_at=start_at,
        end_at=end_at,
        location=meeting.join_url,
        event_type="interview",
        meeting_room_id=meeting.meeting_id if meeting.provider == "livekit" else None,
        participants=[invitation.candidate_id],
    )
    db.add(event)
    await db.flush()
    return event


async def _persist_invitation(
    db: AsyncSession,
    invitation: InterviewInvitation,
    event: CalendarEvent,
    meeting: MeetingArtifact,
    start_at: datetime,
    end_at: datetime,
) -> None:
    invitation.calendar_event_id = event.id
    invitation.scheduled_at = start_at
    invitation.scheduled_end = end_at
    invitation.video_provider = meeting.provider
    invitation.video_meeting_id = meeting.meeting_id
    invitation.video_join_url = meeting.join_url
    invitation.video_host_url = meeting.host_url
    invitation.status = "scheduled"
    invitation.reminder_state = "scheduled"
    invitation.cancelled_at = None
    invitation.cancelled_reason = None
    await db.commit()


async def _cancel_calendar_event(
    db: AsyncSession, invitation: InterviewInvitation,
) -> None:
    if invitation.calendar_event_id is None:
        return
    result = await db.execute(
        select(CalendarEvent).where(CalendarEvent.id == invitation.calendar_event_id),
    )
    event = result.scalar_one_or_none()
    if event is None:
        return
    event.is_cancelled = True
    await db.commit()


async def _cancel_meeting(
    db: AsyncSession, invitation: InterviewInvitation,
) -> None:
    if not invitation.video_provider or not invitation.video_meeting_id:
        return
    try:
        await conferencing_dispatcher.cancel_meeting(
            db,
            user_id=invitation.employer_id,
            provider_key=invitation.video_provider,
            meeting_id=invitation.video_meeting_id,
        )
    except Exception as exc:  # noqa: BLE001 — best-effort cancel
        logger.info(
            "Meeting cancel failed invitation=%s provider=%s: %s",
            invitation.id, invitation.video_provider, exc,
        )


async def _dispatch_invited(
    db: AsyncSession,
    invitation: InterviewInvitation,
    context: dict,
    meeting: MeetingArtifact,
    event: CalendarEvent,
) -> None:
    ics = _build_invite_attachment(invitation, event, context, meeting)
    await notifications_dispatcher.dispatch(
        db,
        event_type="interview.scheduled",
        company_id=context["company_id"],
        template="interview_invited",
        context=context,
        attachments=(ics,) if ics else (),
    )


async def _dispatch_cancelled(
    db: AsyncSession, invitation: InterviewInvitation, context: dict,
) -> None:
    ics = _build_cancel_attachment(invitation, context)
    await notifications_dispatcher.dispatch(
        db,
        event_type="interview.cancelled",
        company_id=context["company_id"],
        template="interview_cancelled",
        context=context,
        attachments=(ics,) if ics else (),
    )


def _build_invite_attachment(
    invitation: InterviewInvitation,
    event: CalendarEvent,
    context: dict,
    meeting: MeetingArtifact,
) -> MessageAttachment | None:
    if event.start_at is None or event.end_at is None:
        return None
    return build_invite(
        IcsRequest(
            uid=f"interview-{invitation.id}@x-trajectory.ru",
            title=f"Интервью: {context['vacancy_title']}",
            description=f"Ссылка: {meeting.join_url}",
            location=meeting.join_url,
            start_at=event.start_at,
            end_at=event.end_at,
            organizer_email=context["organizer_email"],
            attendees=context["attendee_emails"],
            sequence=0,
        ),
    )


def _build_cancel_attachment(
    invitation: InterviewInvitation, context: dict,
) -> MessageAttachment | None:
    if invitation.scheduled_at is None or invitation.scheduled_end is None:
        return None
    return build_cancel(
        IcsRequest(
            uid=f"interview-{invitation.id}@x-trajectory.ru",
            title=f"Интервью: {context['vacancy_title']}",
            description=context.get("reason") or "Интервью отменено",
            location=None,
            start_at=invitation.scheduled_at,
            end_at=invitation.scheduled_end,
            organizer_email=context["organizer_email"],
            attendees=context["attendee_emails"],
            sequence=1,
        ),
    )


async def _schedule_reminders(invitation_id: int, start_at: datetime) -> None:
    for lead in (_REMINDER_24H, _REMINDER_1H):
        fire_at = start_at - lead
        delay = (fire_at - datetime.now(timezone.utc)).total_seconds()
        if delay <= 0:
            continue
        await enqueue(
            "send_reminder_job",
            invitation_id,
            int(lead.total_seconds()),
            _defer_by=delay,
        )


async def _load_user(db: AsyncSession, user_id: str) -> User:
    result = await db.execute(select(User).where(User.id == user_id))
    user = result.scalar_one_or_none()
    if user is None:
        raise LookupError(f"User {user_id} not found")
    return user


async def _load_vacancy(db: AsyncSession, vacancy_id: str) -> Vacancy | None:
    result = await db.execute(select(Vacancy).where(Vacancy.id == vacancy_id))
    return result.scalar_one_or_none()


async def _load_company(
    db: AsyncSession, employer_id: str,
) -> CompanyProfile | None:
    result = await db.execute(
        select(CompanyProfile).where(CompanyProfile.user_id == employer_id),
    )
    return result.scalar_one_or_none()


def _pick_default_conference(company: CompanyProfile | None) -> str | None:
    """Pulled from a dedicated column once CompanyProfile grows it (Phase 5)."""
    _ = company
    return None


def _human_time(dt: datetime | None) -> str:
    if dt is None:
        return ""
    dt_utc = dt if dt.tzinfo else dt.replace(tzinfo=timezone.utc)
    return dt_utc.strftime("%d.%m.%Y %H:%M UTC")
