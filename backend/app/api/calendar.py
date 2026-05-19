"""Calendar & Meeting room API for employers."""

import base64
import hashlib
import hmac
import logging
import secrets
import time
import uuid
from datetime import datetime, timezone
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, Request
from fastapi.responses import PlainTextResponse, HTMLResponse
from livekit.api import AccessToken, VideoGrants
from pydantic import BaseModel
from sqlalchemy import select, or_, cast, Column, String, DateTime, Boolean, Text
from sqlalchemy.dialects.postgresql import JSONB
from sqlalchemy.ext.asyncio import AsyncSession
from sqlalchemy.sql import func

from app.config import settings
from app.database import get_db, Base, async_session
from app.models.user import User
from app.models.vacancy import Vacancy
from app.models.calendar import CalendarEvent, MeetingRoom
from app.models.interview_invitation import InterviewInvitation
from app.models.company_profile import CompanyProfile
from app.services.auth_service import get_current_user, decode_token


_TURN_SECRET = "Datr1x_TURN_Secret_2026_HmacKey!"
_TURN_TTL = 86400  # 24h


def _turn_credentials(identity: str) -> tuple[str, str]:
    """Generate coturn HMAC credentials for the given identity."""
    username = f"{int(time.time()) + _TURN_TTL}:{identity}"
    credential = base64.b64encode(
        hmac.new(_TURN_SECRET.encode(), username.encode(), hashlib.sha1).digest()
    ).decode()
    return username, credential


def _parse_dt(s: str) -> datetime:
    """Parse ISO datetime string, strip timezone to get naive UTC."""
    dt = datetime.fromisoformat(s)
    if dt.tzinfo is not None:
        dt = dt.astimezone(timezone.utc).replace(tzinfo=None)
    return dt


logger = logging.getLogger(__name__)
router = APIRouter(prefix="/calendar", tags=["calendar"])


@router.get("/livekit-token")
async def get_livekit_token(
    request: Request,
    room_id: str = Query(..., description="Meeting room ID"),
    guest_name: Optional[str] = Query(None, description="Guest display name"),
):
    """Generate a LiveKit access token for joining a meeting room."""
    identity: str
    name: str
    auth_header = request.headers.get("Authorization", "")
    if auth_header.startswith("Bearer ") and auth_header[7:].strip():
        user_id = decode_token(auth_header[7:].strip())
        if not user_id:
            raise HTTPException(status_code=401, detail="Invalid token")
        async with async_session() as db:
            result = await db.execute(select(User).where(User.id == user_id))
            user = result.scalar_one_or_none()
        if not user:
            raise HTTPException(status_code=401, detail="User not found")
        identity = user.id
        name = user.name or "Anonymous"
    elif guest_name:
        identity = f"guest_{uuid.uuid4().hex[:12]}"
        name = guest_name
    else:
        raise HTTPException(status_code=401, detail="Auth token or guest_name required")
    # Fetch or generate E2EE secret for this room
    e2ee_secret = None
    async with async_session() as e2ee_db:
        room_row = (
            await e2ee_db.execute(select(MeetingRoom).where(MeetingRoom.id == room_id))
        ).scalar_one_or_none()
        if room_row:
            if not room_row.e2ee_secret:
                room_row.e2ee_secret = secrets.token_urlsafe(48)
                await e2ee_db.commit()
            e2ee_secret = room_row.e2ee_secret

    grant = VideoGrants(room_join=True, room=room_id)
    token = (
        AccessToken(settings.livekit_api_key, settings.livekit_api_secret)
        .with_identity(identity)
        .with_name(name)
        .with_grants(grant)
    )
    turn_user, turn_cred = _turn_credentials(identity)
    return {
        "token": token.to_jwt(),
        "url": settings.livekit_url,
        "e2ee_secret": e2ee_secret,
        "turn_username": turn_user,
        "turn_credential": turn_cred,
    }


# ── Schemas ────────────────────────────────────────────────


class EventCreate(BaseModel):
    title: str
    description: Optional[str] = None
    start_at: str  # ISO datetime
    end_at: str
    location: Optional[str] = None
    color: Optional[str] = "#2563eb"
    event_type: Optional[str] = "meeting"
    participants: Optional[list] = []
    reminders: Optional[list] = [15]
    create_meeting: Optional[bool] = False
    candidate_id: Optional[str] = None
    vacancy_id: Optional[str] = None


class EventUpdate(BaseModel):
    title: Optional[str] = None
    description: Optional[str] = None
    start_at: Optional[str] = None
    end_at: Optional[str] = None
    location: Optional[str] = None
    color: Optional[str] = None
    event_type: Optional[str] = None
    participants: Optional[list] = None
    reminders: Optional[list] = None
    is_cancelled: Optional[bool] = None


# ── Events ─────────────────────────────────────────────────


@router.get("/events")
async def list_events(
    start: Optional[str] = None,
    end: Optional[str] = None,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List calendar events for current user (owner or participant)."""
    q = select(CalendarEvent).where(
        or_(
            CalendarEvent.owner_id == user.id,
            cast(CalendarEvent.participants, JSONB).contains(cast([user.id], JSONB)),
        )
    )
    if start:
        q = q.where(CalendarEvent.start_at >= _parse_dt(start))
    if end:
        q = q.where(CalendarEvent.end_at <= _parse_dt(end))
    q = q.order_by(CalendarEvent.start_at)

    result = await db.execute(q)
    events = result.scalars().all()

    return [_event_to_dict(e, user.id) for e in events]


async def _create_invitation_if_needed(db: AsyncSession, req, user: User, meeting_room_id: str | None) -> InterviewInvitation | None:
    if not (req.candidate_id and req.vacancy_id and user.is_employer):
        return None
    candidate_r = await db.execute(select(User).where(User.id == req.candidate_id))
    if not candidate_r.scalar_one_or_none():
        raise HTTPException(404, "Candidate not found")
    vacancy_r = await db.execute(select(Vacancy).where(Vacancy.id == req.vacancy_id, Vacancy.created_by == user.id))
    if not vacancy_r.scalar_one_or_none():
        raise HTTPException(404, "Vacancy not found")
    invitation = InterviewInvitation(
        employer_id=user.id, candidate_id=req.candidate_id, vacancy_id=req.vacancy_id,
        message=f"Приглашение на собеседование: {req.title}",
        meeting_room_id=meeting_room_id, scheduled_at=_parse_dt(req.start_at), scheduled_end=_parse_dt(req.end_at),
    )
    db.add(invitation)
    return invitation


async def _notify_participants(db: AsyncSession, req, user: User, event, invitation, meeting_room_id, participants):
    from app.api.ws import manager
    for pid in participants:
        if pid != user.id:
            await manager.send_to_user(pid, {
                "type": "calendar_invite", "event_id": event.id, "title": event.title,
                "start_at": req.start_at, "organizer": user.name, "meeting_room_id": meeting_room_id,
            })
    if invitation and req.candidate_id:
        await db.refresh(invitation)
        vacancy_title = (await db.execute(select(Vacancy.title).where(Vacancy.id == req.vacancy_id))).scalar_one_or_none()
        company_name = (await db.execute(select(CompanyProfile.company_name).where(CompanyProfile.user_id == user.id))).scalar_one_or_none()
        await manager.send_to_user(req.candidate_id, {
            "type": "new_invitation", "invitation_id": invitation.id, "initiated_by": "employer",
            "vacancy_title": vacancy_title, "company_name": company_name or user.name,
        })
        import asyncio  # noqa: PLC0415

        from app.services.push_service import notify_user_push  # noqa: PLC0415

        asyncio.create_task(notify_user_push(
            req.candidate_id,
            title="Приглашение на собеседование",
            body=f"{company_name or user.name}: {vacancy_title or event.title}",
            url="/invitations",
        ))


@router.post("/events")
async def create_event(
    req: EventCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Create a new calendar event, optionally with a meeting room."""
    meeting_room_id = None
    if req.create_meeting:
        if not user.is_employer:
            raise HTTPException(403, "Only employers can create video meetings")
        meeting_room_id = str(uuid.uuid4())

    participants = list(req.participants or [])
    if req.candidate_id and req.candidate_id not in participants:
        participants.append(req.candidate_id)

    event = CalendarEvent(
        owner_id=user.id, title=req.title, description=req.description,
        start_at=_parse_dt(req.start_at), end_at=_parse_dt(req.end_at),
        location=req.location, color=req.color, event_type=req.event_type,
        participants=participants, reminders=req.reminders or [15], meeting_room_id=meeting_room_id,
    )
    db.add(event)
    await db.flush()

    if meeting_room_id:
        db.add(MeetingRoom(
            id=meeting_room_id, event_id=event.id, host_id=user.id,
            title=req.title, e2ee_secret=secrets.token_urlsafe(48),
        ))

    invitation = await _create_invitation_if_needed(db, req, user, meeting_room_id)
    await db.commit()
    await db.refresh(event)

    try:
        await _notify_participants(db, req, user, event, invitation, meeting_room_id, participants)
    except Exception as exc:
        logger.debug("Failed to send calendar invite WS notifications", exc_info=exc)

    try:
        await fire_webhooks(db, user.id, "event.created", _event_to_dict(event, user.id))
    except Exception as exc:
        logger.debug("Failed to fire event.created webhooks", exc_info=exc)

    return _event_to_dict(event, user.id)


@router.get("/events/{event_id}")
async def get_event(
    event_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    event = (await db.execute(select(CalendarEvent).where(CalendarEvent.id == event_id))).scalar_one_or_none()
    if not event:
        raise HTTPException(404, "Event not found")
    if event.owner_id != user.id and user.id not in (event.participants or []):
        raise HTTPException(403, "Access denied")
    return _event_to_dict(event, user.id)


@router.put("/events/{event_id}")
async def update_event(
    event_id: int,
    req: EventUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    event = (await db.execute(select(CalendarEvent).where(CalendarEvent.id == event_id))).scalar_one_or_none()
    if not event:
        raise HTTPException(404, "Event not found")
    if event.owner_id != user.id:
        raise HTTPException(403, "Only the owner can edit")

    for field in [
        "title",
        "description",
        "location",
        "color",
        "event_type",
        "participants",
        "reminders",
        "is_cancelled",
    ]:
        val = getattr(req, field)
        if val is not None:
            setattr(event, field, val)
    if req.start_at:
        event.start_at = _parse_dt(req.start_at)
    if req.end_at:
        event.end_at = _parse_dt(req.end_at)

    await db.commit()
    await db.refresh(event)

    try:
        await fire_webhooks(db, user.id, "event.updated", _event_to_dict(event, user.id))
    except Exception as exc:
        logger.debug("Failed to fire event.updated webhooks", exc_info=exc)

    return _event_to_dict(event, user.id)


@router.delete("/events/{event_id}")
async def delete_event(
    event_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    event = (await db.execute(select(CalendarEvent).where(CalendarEvent.id == event_id))).scalar_one_or_none()
    if not event:
        raise HTTPException(404, "Event not found")
    if event.owner_id != user.id:
        raise HTTPException(403, "Only the owner can delete")

    event_data = _event_to_dict(event, user.id)
    meeting_room_id = event.meeting_room_id
    participants = list(event.participants or [])

    # Cancel linked invitations
    cancelled_invitations = []
    if meeting_room_id:
        inv_result = await db.execute(
            select(InterviewInvitation).where(InterviewInvitation.meeting_room_id == meeting_room_id)
        )
        for inv in inv_result.scalars().all():
            inv.status = "cancelled"
            cancelled_invitations.append(inv)

    await db.delete(event)
    await db.commit()

    # Notify participants about cancellation
    try:
        from app.api.ws import manager

        for pid in participants:
            if pid != user.id:
                await manager.send_to_user(
                    pid,
                    {
                        "type": "event_cancelled",
                        "event_id": event_id,
                        "title": event_data.get("title", ""),
                        "organizer": user.name,
                    },
                )

        # Notify candidates about invitation cancellation
        for inv in cancelled_invitations:
            vac_r = await db.execute(select(Vacancy.title).where(Vacancy.id == inv.vacancy_id))
            vacancy_title = vac_r.scalar_one_or_none()
            comp_r = await db.execute(select(CompanyProfile.company_name).where(CompanyProfile.user_id == user.id))
            company_name = comp_r.scalar_one_or_none()
            await manager.send_to_user(
                inv.candidate_id,
                {
                    "type": "invitation_update",
                    "invitation_id": inv.id,
                    "status": "cancelled",
                    "vacancy_title": vacancy_title,
                    "company_name": company_name or user.name,
                    "message": f"Встреча «{event_data.get('title', '')}» была отменена",
                },
            )
    except Exception as exc:
        logger.debug("Failed to send event cancellation WS notifications", exc_info=exc)

    try:
        await fire_webhooks(db, user.id, "event.deleted", event_data)
    except Exception as exc:
        logger.debug("Failed to fire event.deleted webhooks", exc_info=exc)

    return {"ok": True}


# ── Meeting rooms ──────────────────────────────────────────


@router.post("/meetings")
async def create_meeting(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Create an instant meeting room (no calendar event)."""
    if not user.is_employer:
        raise HTTPException(403, "Only employers can create video meetings")
    room_id = str(uuid.uuid4())
    room = MeetingRoom(
        id=room_id,
        host_id=user.id,
        title=f"Встреча {user.name}",
        e2ee_secret=secrets.token_urlsafe(48),
    )
    db.add(room)
    await db.commit()
    return {"room_id": room_id, "title": room.title}


@router.get("/meetings/{room_id}")
async def get_meeting(
    room_id: str,
    db: AsyncSession = Depends(get_db),
):
    """Public endpoint — anyone with the link can see meeting info."""
    room = (await db.execute(select(MeetingRoom).where(MeetingRoom.id == room_id))).scalar_one_or_none()
    if not room:
        raise HTTPException(404, "Meeting not found")
    return {
        "id": room.id,
        "host_id": room.host_id,
        "title": room.title,
        "is_active": room.is_active,
        "participant_ids": room.participant_ids or [],
        "created_at": str(room.created_at),
    }


async def _resolve_invitation(db: AsyncSession, room_id: str, room, event) -> tuple[str | None, str | None]:
    """Resolve vacancy title and candidate name from invitation."""
    vacancy_title = None
    candidate_name = None
    inv_r = await db.execute(
        select(InterviewInvitation.vacancy_id, InterviewInvitation.candidate_id)
        .where(InterviewInvitation.meeting_room_id == room_id).limit(1)
    )
    inv_row = inv_r.first()
    if not inv_row and event:
        inv_r = await db.execute(
            select(InterviewInvitation.vacancy_id, InterviewInvitation.candidate_id)
            .where(InterviewInvitation.employer_id == room.host_id, InterviewInvitation.scheduled_at == event.start_at).limit(1)
        )
        inv_row = inv_r.first()
    if inv_row:
        if inv_row.vacancy_id:
            vacancy_title = (await db.execute(select(Vacancy.title).where(Vacancy.id == inv_row.vacancy_id))).scalar_one_or_none()
        if inv_row.candidate_id:
            candidate_name = (await db.execute(select(User.name).where(User.id == inv_row.candidate_id))).scalar_one_or_none()
    return vacancy_title, candidate_name


def _format_meeting_time(event) -> str | None:
    if not event or not event.start_at:
        return None
    from datetime import timedelta as td
    msk = td(hours=3)
    start_msk = event.start_at + msk
    days_ru = ["Понедельник", "Вторник", "Среда", "Четверг", "Пятница", "Суббота", "Воскресенье"]
    day_name = days_ru[start_msk.weekday()]
    start_str = start_msk.strftime("%d-%m-%y")
    time_start = start_msk.strftime("%H:%M")
    if event.end_at:
        time_end = (event.end_at + msk).strftime("%H:%M")
        return f"\U0001f550 {start_str}, {day_name}, {time_start} \u2013 {time_end}"
    return f"\U0001f550 {start_str}, {day_name}, {time_start}"


def _build_og_html(title: str, description: str, room_id: str) -> str:
    from html import escape
    url = f"https://x-trajectory.ru/meeting/{room_id}"
    return (
        f'<!DOCTYPE html><html><head><meta charset="utf-8">'
        f'<meta property="og:type" content="website">'
        f'<meta property="og:url" content="{escape(url)}">'
        f'<meta property="og:title" content="{escape(title)}">'
        f'<meta property="og:description" content="{escape(description)}">'
        f'<meta property="og:image" content="https://x-trajectory.ru/og-image.svg">'
        f'<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">'
        f'<meta property="og:site_name" content="Траектория"><meta property="og:locale" content="ru_RU">'
        f'<meta name="twitter:card" content="summary_large_image">'
        f'<meta name="twitter:title" content="{escape(title)}">'
        f'<meta name="twitter:description" content="{escape(description)}">'
        f'<meta http-equiv="refresh" content="0;url={escape(url)}">'
        f'</head><body></body></html>'
    )


@router.get("/meetings/{room_id}/og")
async def meeting_og(room_id: str, db: AsyncSession = Depends(get_db)):
    """Return HTML with Open Graph meta tags for link previews."""
    room = (await db.execute(select(MeetingRoom).where(MeetingRoom.id == room_id))).scalar_one_or_none()

    if not room:
        return HTMLResponse(_build_og_html("Встреча не найдена", "Эта встреча не существует или была удалена.", room_id))

    host = (await db.execute(select(User).where(User.id == room.host_id))).scalar_one_or_none()
    host_name = host.name if host else "Неизвестный"
    company_name = None
    if host:
        company_name = (await db.execute(select(CompanyProfile.company_name).where(CompanyProfile.user_id == host.id))).scalar_one_or_none()

    event = None
    if room.event_id:
        event = (await db.execute(select(CalendarEvent).where(CalendarEvent.id == room.event_id))).scalar_one_or_none()

    vacancy_title, candidate_name = await _resolve_invitation(db, room_id, room, event)

    lines = []
    if company_name:
        lines.append(f"Компания: {company_name}")
    if vacancy_title:
        lines.append(f"Вакансия: {vacancy_title}")
    time_line = _format_meeting_time(event)
    if time_line:
        lines.append(time_line)
    lines.append(f"Организатор: {host_name}")
    if candidate_name:
        lines.append(f"Соискатель: {candidate_name}")
    lines.append("Ссылка на встречу активна 6 часов" if room.is_active else "Встреча завершена")

    return HTMLResponse(_build_og_html("Видеовстреча — Траектория", "\n".join(lines), room_id))


@router.post("/meetings/{room_id}/end")
async def end_meeting(
    room_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    room = (await db.execute(select(MeetingRoom).where(MeetingRoom.id == room_id))).scalar_one_or_none()
    if not room:
        raise HTTPException(404, "Meeting not found")
    if room.host_id != user.id:
        raise HTTPException(403, "Only the host can end")

    room.is_active = False
    room.ended_at = datetime.utcnow()
    await db.commit()

    # Notify all participants
    try:
        from app.api.ws import manager

        for pid in room.participant_ids or []:
            await manager.send_to_user(
                pid,
                {
                    "type": "meeting_ended",
                    "room_id": room_id,
                },
            )
    except Exception as exc:
        logger.debug("Failed to send meeting_ended WS notifications", exc_info=exc)

    return {"ok": True}


# ── Integrations ──────────────────────────────────────────


class CalendarIntegration(Base):
    __tablename__ = "calendar_integrations"
    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(String, nullable=False, index=True)
    provider = Column(String(30), nullable=False)  # google, outlook, yandex, notion
    enabled = Column(Boolean, default=True)
    external_calendar_id = Column(String(500), nullable=True)
    sync_token = Column(Text, nullable=True)
    last_synced_at = Column(DateTime, nullable=True)
    created_at = Column(DateTime, server_default=func.now())


class IntegrationToggle(BaseModel):
    provider: str
    enabled: bool
    external_calendar_id: Optional[str] = None


@router.get("/ical-token")
async def get_or_create_ical_token(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get or create a unique iCal subscription token for the user."""
    from sqlalchemy import text

    row = (await db.execute(text("SELECT ical_token FROM users WHERE id = :uid"), {"uid": user.id})).first()
    token = row[0] if row and row[0] else None
    if not token:
        token = secrets.token_urlsafe(32)
        await db.execute(
            text("UPDATE users SET ical_token = :tok WHERE id = :uid"),
            {"tok": token, "uid": user.id},
        )
        await db.commit()
    return {"token": token}


@router.get("/export.ics")
async def export_ical(
    token: str = Query(...),
    db: AsyncSession = Depends(get_db),
):
    """Public iCal feed — subscribe from Google Calendar / Outlook / Yandex."""
    from sqlalchemy import text

    row = (await db.execute(text("SELECT id FROM users WHERE ical_token = :tok"), {"tok": token})).first()
    if not row:
        raise HTTPException(403, "Invalid token")
    user_id = row[0]

    result = await db.execute(
        select(CalendarEvent)
        .where(
            or_(
                CalendarEvent.owner_id == user_id,
                cast(CalendarEvent.participants, JSONB).contains(cast([user_id], JSONB)),
            )
        )
        .where(CalendarEvent.is_cancelled == False)
        .order_by(CalendarEvent.start_at)
    )
    events = result.scalars().all()

    lines = [
        "BEGIN:VCALENDAR",
        "VERSION:2.0",
        "PRODID:-//Trajectory//Calendar//RU",
        "CALSCALE:GREGORIAN",
        "METHOD:PUBLISH",
        "X-WR-CALNAME:Траектория",
        "X-WR-TIMEZONE:UTC",
    ]
    for ev in events:
        uid = hashlib.md5(f"trajectory-event-{ev.id}".encode(), usedforsecurity=False).hexdigest()
        lines += [
            "BEGIN:VEVENT",
            f"UID:{uid}@trajectory",
            f"DTSTART:{ev.start_at.strftime('%Y%m%dT%H%M%SZ')}",
            f"DTEND:{ev.end_at.strftime('%Y%m%dT%H%M%SZ')}",
            f"SUMMARY:{_ical_escape(ev.title)}",
        ]
        if ev.description:
            lines.append(f"DESCRIPTION:{_ical_escape(ev.description)}")
        if ev.location:
            lines.append(f"LOCATION:{_ical_escape(ev.location)}")
        if ev.meeting_room_id:
            lines.append(f"URL:{{ORIGIN}}/meeting/{ev.meeting_room_id}")
        lines.append(f"CREATED:{ev.created_at.strftime('%Y%m%dT%H%M%SZ')}" if ev.created_at else "")
        lines += ["END:VEVENT"]
    lines.append("END:VCALENDAR")

    return PlainTextResponse(
        "\r\n".join(line for line in lines if line),
        media_type="text/calendar; charset=utf-8",
        headers={"Content-Disposition": "attachment; filename=trajectory-calendar.ics"},
    )


@router.get("/integrations")
async def list_integrations(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(CalendarIntegration).where(CalendarIntegration.user_id == user.id))
    integrations = result.scalars().all()
    return [
        {
            "id": i.id,
            "provider": i.provider,
            "enabled": i.enabled,
            "external_calendar_id": i.external_calendar_id,
            "last_synced_at": i.last_synced_at.isoformat() if i.last_synced_at else None,
        }
        for i in integrations
    ]


@router.post("/integrations")
async def toggle_integration(
    req: IntegrationToggle,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if req.provider not in ("google", "outlook", "yandex", "notion", "zapier", "make"):
        raise HTTPException(400, "Unknown provider")

    result = await db.execute(
        select(CalendarIntegration).where(
            CalendarIntegration.user_id == user.id,
            CalendarIntegration.provider == req.provider,
        )
    )
    existing = result.scalar_one_or_none()

    if existing:
        existing.enabled = req.enabled
        if req.external_calendar_id is not None:
            existing.external_calendar_id = req.external_calendar_id
    else:
        integration = CalendarIntegration(
            user_id=user.id,
            provider=req.provider,
            enabled=req.enabled,
            external_calendar_id=req.external_calendar_id,
        )
        db.add(integration)

    await db.commit()
    return {"ok": True}


@router.delete("/integrations/{provider}")
async def remove_integration(
    provider: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(CalendarIntegration).where(
            CalendarIntegration.user_id == user.id,
            CalendarIntegration.provider == provider,
        )
    )
    existing = result.scalar_one_or_none()
    if existing:
        await db.delete(existing)
        await db.commit()
    return {"ok": True}


# ── Webhooks (Zapier / Make) ──────────────────────────────


class WebhookCreate(BaseModel):
    url: str
    events: list[str] = ["event.created", "event.updated", "event.deleted", "meeting.started", "meeting.ended"]


class WebhookModel(Base):
    __tablename__ = "calendar_webhooks"
    id = Column(String, primary_key=True, default=lambda: str(uuid.uuid4()))
    user_id = Column(String, nullable=False, index=True)
    url = Column(Text, nullable=False)
    secret = Column(String(64), nullable=False)
    events = Column(JSONB, default=list)
    is_active = Column(Boolean, default=True)
    created_at = Column(DateTime, server_default=func.now())


@router.get("/webhooks")
async def list_webhooks(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(select(WebhookModel).where(WebhookModel.user_id == user.id))
    return [
        {
            "id": w.id,
            "url": w.url,
            "secret": w.secret,
            "events": w.events,
            "is_active": w.is_active,
            "created_at": w.created_at.isoformat() if w.created_at else None,
        }
        for w in result.scalars().all()
    ]


@router.post("/webhooks")
async def create_webhook(
    req: WebhookCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    from app.utils.url_safety import UnsafeURLError, require_safe_url

    try:
        require_safe_url(req.url)
    except UnsafeURLError as exc:
        raise HTTPException(400, f"Refused webhook URL: {exc}") from None

    secret = secrets.token_urlsafe(32)
    webhook = WebhookModel(
        user_id=user.id,
        url=req.url,
        secret=secret,
        events=req.events,
    )
    db.add(webhook)
    await db.commit()
    await db.refresh(webhook)
    return {
        "id": webhook.id,
        "url": webhook.url,
        "secret": secret,
        "events": webhook.events,
        "is_active": True,
    }


@router.delete("/webhooks/{webhook_id}")
async def delete_webhook(
    webhook_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(WebhookModel).where(
            WebhookModel.id == webhook_id,
            WebhookModel.user_id == user.id,
        )
    )
    webhook = result.scalar_one_or_none()
    if not webhook:
        raise HTTPException(404, "Webhook not found")
    await db.delete(webhook)
    await db.commit()
    return {"ok": True}


@router.post("/webhooks/test/{webhook_id}")
async def test_webhook(
    webhook_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Send a test ping to the webhook URL."""
    result = await db.execute(
        select(WebhookModel).where(
            WebhookModel.id == webhook_id,
            WebhookModel.user_id == user.id,
        )
    )
    webhook = result.scalar_one_or_none()
    if not webhook:
        raise HTTPException(404, "Webhook not found")

    import httpx

    from app.utils.url_safety import is_safe_external_url

    if not is_safe_external_url(webhook.url):
        return {"ok": False, "error": "Target URL is no longer safe to reach"}

    payload = {
        "event": "test.ping",
        "timestamp": datetime.utcnow().isoformat(),
        "data": {"message": "Webhook test from Trajectory"},
    }
    try:
        async with httpx.AsyncClient(timeout=10) as client:
            resp = await client.post(
                webhook.url,
                json=payload,
                headers={
                    "X-Trajectory-Signature": hashlib.sha256((webhook.secret + payload["timestamp"]).encode()).hexdigest(),
                    "Content-Type": "application/json",
                },
            )
        return {"ok": True, "status_code": resp.status_code}
    except Exception as e:
        return {"ok": False, "error": str(e)}


async def fire_webhooks(db: AsyncSession, user_id: str, event_type: str, data: dict):
    """Fire all active webhooks for a user (call from event handlers)."""
    result = await db.execute(
        select(WebhookModel).where(
            WebhookModel.user_id == user_id,
            WebhookModel.is_active == True,
        )
    )
    webhooks = result.scalars().all()

    import httpx

    from app.utils.url_safety import is_safe_external_url

    ts = datetime.utcnow().isoformat()
    for wh in webhooks:
        if event_type not in (wh.events or []):
            continue
        # A webhook URL may have been safe at creation but resolves to an
        # internal address now (DNS rebinding). Recheck on every fire.
        if not is_safe_external_url(wh.url):
            logger.warning("Skipping webhook %s: URL no longer safe", wh.id)
            continue
        payload = {"event": event_type, "timestamp": ts, "data": data}
        try:
            async with httpx.AsyncClient(timeout=10) as client:
                await client.post(
                    wh.url,
                    json=payload,
                    headers={
                        "X-Trajectory-Signature": hashlib.sha256((wh.secret + ts).encode()).hexdigest(),
                        "Content-Type": "application/json",
                    },
                )
        except Exception as exc:
            logger.debug("Failed to deliver webhook to %s", wh.url, exc_info=exc)


def _ical_escape(s: str) -> str:
    _replacements = [("\\", "\\\\"), ("\x3b", "\\\x3b"), (",", "\\,"), ("\n", "\\n")]
    for old, new in _replacements:
        s = s.replace(old, new)
    return s


# ── Helpers ────────────────────────────────────────────────


def _event_to_dict(event: CalendarEvent, user_id: str) -> dict:
    return {
        "id": event.id,
        "title": event.title,
        "description": event.description,
        "start_at": event.start_at.isoformat() if event.start_at else None,
        "end_at": event.end_at.isoformat() if event.end_at else None,
        "location": event.location,
        "color": event.color,
        "event_type": event.event_type,
        "meeting_room_id": event.meeting_room_id,
        "participants": event.participants or [],
        "reminders": event.reminders or [],
        "is_cancelled": event.is_cancelled,
        "is_owner": event.owner_id == user_id,
        "owner_id": event.owner_id,
        "created_at": event.created_at.isoformat() if event.created_at else None,
    }
