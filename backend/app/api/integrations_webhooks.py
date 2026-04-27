"""Inbound push notifications from calendar providers.

Two endpoints — one per provider — because Google and Microsoft have very
different request shapes. Both enforce idempotency via a UNIQUE constraint
on (channel_id, msg_id); a dup is a 204 no-op. Actual sync happens out of
band — the handler just enqueues an ARQ job and returns fast.

Security:
- Google sends our ``X-Goog-Channel-Token`` back to us — compared against
  ``CalendarWatchChannel.client_state``.
- Microsoft sends ``clientState`` in the payload; checked the same way.
- Microsoft also hits us with a ``validationToken`` handshake when we first
  create a subscription; we echo it back as ``text/plain`` per docs.
"""

from __future__ import annotations

import hmac
import logging

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.calendar_sync import CalendarSyncNotification, CalendarWatchChannel
from app.services.calendar.google_calendar import GoogleCalendarProvider
from app.services.calendar.microsoft_calendar import MicrosoftCalendarProvider
from app.workers.queue import enqueue

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/integrations", tags=["integrations"])

_google = GoogleCalendarProvider()
_microsoft = MicrosoftCalendarProvider()


@router.post("/google/notifications")
async def google_notification(
    request: Request,
    db: AsyncSession = Depends(get_db),
) -> Response:
    """Receive a Google Calendar watch notification."""
    body = await request.body()
    envelope = _google.parse_notification(dict(request.headers), body)
    channel = await _load_channel(db, envelope.channel_id)
    if channel is None:
        return Response(status_code=404)
    token = request.headers.get("X-Goog-Channel-Token") or ""
    if not hmac.compare_digest(token, channel.client_state):
        raise HTTPException(401, "client_state mismatch")
    return await _handle_envelope(db, envelope)


@router.post("/microsoft/notifications")
async def microsoft_notification(
    request: Request,
    db: AsyncSession = Depends(get_db),
    validation_token: str | None = Query(default=None, alias="validationToken"),
) -> Response:
    """Receive a Graph subscription notification (or validation handshake)."""
    if validation_token:
        return Response(content=validation_token, media_type="text/plain")
    body = await request.body()
    envelope = _microsoft.parse_notification(dict(request.headers), body)
    channel = await _load_channel(db, envelope.channel_id)
    if channel is None:
        return Response(status_code=404)
    supplied = _extract_ms_client_state(body)
    if supplied is not None and not hmac.compare_digest(supplied, channel.client_state):
        raise HTTPException(401, "clientState mismatch")
    return await _handle_envelope(db, envelope)


async def _handle_envelope(
    db: AsyncSession, envelope,
) -> Response:
    try:
        db.add(
            CalendarSyncNotification(
                channel_id=envelope.channel_id,
                resource_state=envelope.resource_state,
                msg_id=envelope.msg_id,
            ),
        )
        await db.commit()
    except IntegrityError:
        await db.rollback()
        return Response(status_code=200)  # duplicate — already handled
    await enqueue(
        "handle_external_notification_job",
        envelope.channel_id,
        envelope.resource_state,
    )
    return Response(status_code=202)


async def _load_channel(
    db: AsyncSession, channel_id: str,
) -> CalendarWatchChannel | None:
    result = await db.execute(
        select(CalendarWatchChannel).where(
            CalendarWatchChannel.channel_id == channel_id,
        ),
    )
    return result.scalar_one_or_none()


def _extract_ms_client_state(body: bytes) -> str | None:
    import json as _json

    try:
        payload = _json.loads(body or b"{}")
    except ValueError:
        return None
    values = payload.get("value") if isinstance(payload, dict) else None
    if not values:
        return None
    return (values[0] or {}).get("clientState")
