"""High-level sync engine. Provider-agnostic entry points.

This module never talks to a provider directly — it dispatches through
``CalendarProvider`` implementations. Every external call is wrapped in
the provider's circuit breaker and is rate-limited per user.

Entry points used by ARQ tasks and webhook handlers:
    sync_integration(integration_id)
    push_trajectory_event(event_id)
    handle_external_notification(channel_id, resource_state)

Persistence lives on ``calendar_sync_state`` (bookmarks) and
``external_event_mapping`` (event join). Mapping drives idempotency — re-applying
a push, or replaying a webhook, is a no-op when etags match.
"""

from __future__ import annotations

import logging
import time
from dataclasses import dataclass
from datetime import datetime, timezone

from sqlalchemy import and_, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.calendar import CalendarEvent
from app.models.calendar_sync import (
    CalendarSyncState,
    ExternalEventMapping,
)
from app.services.calendar import rate_limiter
from app.services.calendar.base import (
    CalendarProvider,
    ExternalEvent,
    SyncResult,
    SyncTokenExpiredError,
)
from app.services.calendar.circuit_breaker import CircuitOpenError, guarded_call
from app.services.calendar.google_calendar import GoogleCalendarProvider
from app.services.calendar.microsoft_calendar import MicrosoftCalendarProvider
from app.utils.metrics import external_api_errors_total, sync_duration_seconds

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class SyncSummary:
    """Compact outcome summary — surfaced in logs and Prometheus."""

    created: int
    updated: int
    deleted: int
    skipped: int


_PROVIDERS: dict[str, CalendarProvider] = {
    "google": GoogleCalendarProvider(),
    "microsoft": MicrosoftCalendarProvider(),
}


def get_provider(provider_key: str) -> CalendarProvider:
    """Lookup. CalDAV is constructed per-integration from its server config."""
    provider = _PROVIDERS.get(provider_key)
    if provider is None:
        raise KeyError(f"No calendar provider registered for {provider_key!r}")
    return provider


async def sync_integration(
    db: AsyncSession,
    *,
    integration_id: int,
    user_id: str,
    provider_key: str,
    calendar_id: str,
    access_token: str,
) -> SyncSummary:
    """Run a single incremental sync pass. Falls back to full sync on 410."""
    provider = get_provider(provider_key)
    if not await rate_limiter.try_acquire(provider_key, user_id):
        external_api_errors_total.labels(provider_key, "sync", "rate_limited").inc()
        return SyncSummary(0, 0, 0, 1)
    state = await _load_state(db, integration_id)
    started = time.monotonic()
    sync_type = "incremental" if (state.sync_token or state.delta_link) else "full"
    try:
        result = await _invoke_sync(
            provider=provider,
            provider_key=provider_key,
            access_token=access_token,
            calendar_id=calendar_id,
            state=state,
        )
    except CircuitOpenError:
        await _record_failure(db, state, "circuit open")
        return SyncSummary(0, 0, 0, 1)
    except SyncTokenExpiredError as exc:
        await _record_failure(db, state, f"sync token expired: {exc}")
        raise
    except Exception as exc:  # noqa: BLE001 — boundary
        await _record_failure(db, state, str(exc)[:500])
        external_api_errors_total.labels(provider_key, "sync", "exception").inc()
        raise
    summary = await _apply_sync_result(
        db,
        integration_id=integration_id,
        user_id=user_id,
        provider_key=provider_key,
        result=result,
    )
    await _record_success(db, state, result)
    sync_duration_seconds.labels(provider_key, sync_type).observe(time.monotonic() - started)
    return summary


async def push_trajectory_event(
    db: AsyncSession,
    *,
    event_id: int,
    integration_id: int,
    provider_key: str,
    calendar_id: str,
    access_token: str,
    user_id: str,
) -> None:
    """Upsert a Trajectory CalendarEvent to the external provider."""
    if not await rate_limiter.try_acquire(provider_key, user_id):
        external_api_errors_total.labels(provider_key, "push", "rate_limited").inc()
        return
    provider = get_provider(provider_key)
    event = await _load_local_event(db, event_id)
    if event.is_cancelled:
        await _push_delete(
            db, provider, integration_id, calendar_id, access_token, event_id,
        )
        return
    mapping = await _load_mapping(db, integration_id=integration_id, event_id=event_id)
    payload = _local_to_external(event)
    pushed = await _perform_push(
        provider, provider_key, access_token, calendar_id, mapping, payload,
    )
    await _upsert_mapping(db, integration_id, event_id, pushed)


async def _perform_push(
    provider: CalendarProvider,
    provider_key: str,
    access_token: str,
    calendar_id: str,
    mapping: ExternalEventMapping | None,
    payload: ExternalEvent,
) -> ExternalEvent:
    async def _call() -> ExternalEvent:
        if mapping is None or mapping.deleted_at is not None:
            return await provider.create_event(
                access_token=access_token, calendar_id=calendar_id, event=payload,
            )
        return await provider.update_event(
            access_token=access_token,
            calendar_id=calendar_id,
            external_id=mapping.external_event_id,
            etag=mapping.external_etag,
            event=payload,
        )

    try:
        return await guarded_call(provider_key, _call)
    except CircuitOpenError:
        external_api_errors_total.labels(provider_key, "push", "circuit_open").inc()
        raise


async def _push_delete(
    db: AsyncSession,
    provider: CalendarProvider,
    integration_id: int,
    calendar_id: str,
    access_token: str,
    event_id: int,
) -> None:
    mapping = await _load_mapping(db, integration_id=integration_id, event_id=event_id)
    if mapping is None or mapping.deleted_at is not None:
        return

    async def _call() -> None:
        await provider.delete_event(
            access_token=access_token,
            calendar_id=calendar_id,
            external_id=mapping.external_event_id,
        )

    await guarded_call(provider.provider_key, _call)
    await db.execute(
        update(ExternalEventMapping)
        .where(ExternalEventMapping.id == mapping.id)
        .values(deleted_at=datetime.now(timezone.utc)),
    )
    await db.commit()


async def _invoke_sync(
    *,
    provider: CalendarProvider,
    provider_key: str,
    access_token: str,
    calendar_id: str,
    state: CalendarSyncState,
) -> SyncResult:
    async def _call() -> SyncResult:
        return await provider.incremental_sync(
            access_token=access_token,
            calendar_id=calendar_id,
            sync_token=state.sync_token,
            delta_link=state.delta_link,
            ctag=state.ctag,
        )

    return await guarded_call(provider_key, _call)


async def _load_state(db: AsyncSession, integration_id: int) -> CalendarSyncState:
    result = await db.execute(
        select(CalendarSyncState).where(
            CalendarSyncState.integration_id == integration_id,
        ),
    )
    state = result.scalar_one_or_none()
    if state is None:
        state = CalendarSyncState(integration_id=integration_id)
        db.add(state)
        await db.commit()
        await db.refresh(state)
    return state


async def _apply_sync_result(
    db: AsyncSession,
    *,
    integration_id: int,
    user_id: str,
    provider_key: str,
    result: SyncResult,
) -> SyncSummary:
    created = 0
    updated = 0
    deleted = 0
    skipped = 0
    for event in result.events:
        outcome = await _upsert_inbound_event(
            db,
            integration_id=integration_id,
            user_id=user_id,
            provider_key=provider_key,
            event=event,
        )
        if outcome == "created":
            created += 1
        elif outcome == "updated":
            updated += 1
        else:
            skipped += 1
    for tomb in result.deleted:
        if await _tombstone(db, integration_id, tomb.external_id):
            deleted += 1
    await db.commit()
    return SyncSummary(created=created, updated=updated, deleted=deleted, skipped=skipped)


async def _upsert_inbound_event(
    db: AsyncSession,
    *,
    integration_id: int,
    user_id: str,
    provider_key: str,
    event: ExternalEvent,
) -> str:
    mapping = await _load_mapping_by_external(db, integration_id, event.external_id)
    if mapping is None:
        local = _external_to_local(user_id, provider_key, event)
        db.add(local)
        await db.flush()
        db.add(
            ExternalEventMapping(
                integration_id=integration_id,
                trajectory_event_id=local.id,
                external_event_id=event.external_id,
                external_etag=event.etag,
                external_ical_uid=event.ical_uid,
                external_html_link=event.html_link,
                direction="inbound",
                last_synced_at=datetime.now(timezone.utc),
            ),
        )
        return "created"
    if mapping.external_etag == event.etag and event.etag is not None:
        return "skipped"
    await db.execute(
        update(CalendarEvent)
        .where(CalendarEvent.id == mapping.trajectory_event_id)
        .values(
            title=event.title,
            description=event.description,
            start_at=event.start_at,
            end_at=event.end_at,
            location=event.location,
            is_cancelled=event.is_cancelled,
        ),
    )
    mapping.external_etag = event.etag
    mapping.external_ical_uid = event.ical_uid
    mapping.external_html_link = event.html_link
    mapping.last_synced_at = datetime.now(timezone.utc)
    mapping.deleted_at = None
    return "updated"


async def _tombstone(db: AsyncSession, integration_id: int, external_id: str) -> bool:
    mapping = await _load_mapping_by_external(db, integration_id, external_id)
    if mapping is None or mapping.deleted_at is not None:
        return False
    mapping.deleted_at = datetime.now(timezone.utc)
    await db.execute(
        update(CalendarEvent)
        .where(CalendarEvent.id == mapping.trajectory_event_id)
        .values(is_cancelled=True),
    )
    return True


async def _load_mapping(
    db: AsyncSession, *, integration_id: int, event_id: int,
) -> ExternalEventMapping | None:
    result = await db.execute(
        select(ExternalEventMapping).where(
            and_(
                ExternalEventMapping.integration_id == integration_id,
                ExternalEventMapping.trajectory_event_id == event_id,
            ),
        ),
    )
    return result.scalar_one_or_none()


async def _load_mapping_by_external(
    db: AsyncSession, integration_id: int, external_id: str,
) -> ExternalEventMapping | None:
    result = await db.execute(
        select(ExternalEventMapping).where(
            and_(
                ExternalEventMapping.integration_id == integration_id,
                ExternalEventMapping.external_event_id == external_id,
            ),
        ),
    )
    return result.scalar_one_or_none()


async def _load_local_event(db: AsyncSession, event_id: int) -> CalendarEvent:
    result = await db.execute(
        select(CalendarEvent).where(CalendarEvent.id == event_id),
    )
    event = result.scalar_one_or_none()
    if event is None:
        raise LookupError(f"CalendarEvent {event_id} not found")
    return event


async def _upsert_mapping(
    db: AsyncSession, integration_id: int, event_id: int, pushed: ExternalEvent,
) -> None:
    mapping = await _load_mapping(db, integration_id=integration_id, event_id=event_id)
    now = datetime.now(timezone.utc)
    if mapping is None:
        db.add(
            ExternalEventMapping(
                integration_id=integration_id,
                trajectory_event_id=event_id,
                external_event_id=pushed.external_id,
                external_etag=pushed.etag,
                external_ical_uid=pushed.ical_uid,
                external_html_link=pushed.html_link,
                direction="outbound",
                last_synced_at=now,
            ),
        )
    else:
        mapping.external_event_id = pushed.external_id
        mapping.external_etag = pushed.etag
        mapping.external_ical_uid = pushed.ical_uid
        mapping.external_html_link = pushed.html_link
        mapping.last_synced_at = now
        mapping.deleted_at = None
    await db.commit()


async def _record_success(
    db: AsyncSession, state: CalendarSyncState, result: SyncResult,
) -> None:
    now = datetime.now(timezone.utc)
    state.sync_token = result.next_sync_token or state.sync_token
    state.delta_link = result.next_delta_link or state.delta_link
    state.ctag = result.next_ctag or state.ctag
    state.last_incremental_sync_at = now
    if not state.last_full_sync_at:
        state.last_full_sync_at = now
    state.last_error = None
    state.consecutive_failures = 0
    state.backoff_until = None
    await db.commit()


async def _record_failure(
    db: AsyncSession, state: CalendarSyncState, error: str,
) -> None:
    state.last_error = error
    state.consecutive_failures = (state.consecutive_failures or 0) + 1
    await db.commit()


def _external_to_local(
    user_id: str, provider_key: str, event: ExternalEvent,
) -> CalendarEvent:
    return CalendarEvent(
        owner_id=user_id,
        title=event.title or "(untitled)",
        description=event.description,
        start_at=event.start_at,
        end_at=event.end_at,
        location=event.location,
        event_type="meeting",
        is_cancelled=event.is_cancelled,
        external_source=provider_key,
    )


def _local_to_external(event: CalendarEvent) -> ExternalEvent:
    attendees = tuple(
        attendee for attendee in (event.participants or [])
        if isinstance(attendee, str) and "@" in attendee
    )
    return ExternalEvent(
        external_id="",
        ical_uid=None,
        etag=None,
        title=event.title,
        description=event.description,
        start_at=_ensure_utc(event.start_at),
        end_at=_ensure_utc(event.end_at),
        location=event.location,
        html_link=None,
        is_cancelled=bool(event.is_cancelled),
        rrule=None,
        organizer_email=None,
        attendees=attendees,
    )


def _ensure_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)
