"""ARQ tasks for the calendar sync engine.

Separated from the orchestrator so worker lifecycle, DB sessions, and
metrics are concentrated here. Every task opens its own session and closes
it — we never share sessions across arq jobs.
"""

from __future__ import annotations

import logging

from sqlalchemy import and_, select

from app.database import async_session
from app.models.calendar import CalendarEvent
from app.models.calendar_sync import (
    CalendarSyncNotification,
    CalendarWatchChannel,
    ExternalEventMapping,
)
from app.services import oauth_service
from app.services.calendar import sync_orchestrator

logger = logging.getLogger(__name__)


async def sync_integration_job(
    ctx: dict,
    integration_id: int,
    user_id: str,
    oauth_account_id: str,
    provider_key: str,
    calendar_id: str,
) -> dict:
    """Run a sync pass for one integration. Idempotent — safe to retry."""
    async with async_session() as db:
        access_token = await oauth_service.get_access_token(
            db=db, account_id=oauth_account_id,
        )
        summary = await sync_orchestrator.sync_integration(
            db,
            integration_id=integration_id,
            user_id=user_id,
            provider_key=provider_key,
            calendar_id=calendar_id,
            access_token=access_token,
        )
    logger.info(
        "sync_integration %s (%s) — created=%d updated=%d deleted=%d skipped=%d",
        integration_id, provider_key,
        summary.created, summary.updated, summary.deleted, summary.skipped,
    )
    return {
        "created": summary.created,
        "updated": summary.updated,
        "deleted": summary.deleted,
        "skipped": summary.skipped,
    }


async def push_event_job(
    ctx: dict,
    event_id: int,
) -> dict:
    """Push a Trajectory event to every active integration of its owner."""
    async with async_session() as db:
        event = await _load_event(db, event_id)
        if event is None:
            return {"pushed": 0, "reason": "event missing"}
        pushed = await _push_to_integrations(db, event)
    return {"pushed": pushed}


async def handle_external_notification_job(
    ctx: dict,
    channel_id: str,
    resource_state: str | None,
) -> dict:
    """Fan-out from an incoming webhook: find the integration and sync it."""
    async with async_session() as db:
        channel = await _load_channel(db, channel_id)
        if channel is None:
            return {"handled": False, "reason": "channel unknown"}
        integration = await _load_integration(db, channel.integration_id)
        if integration is None:
            return {"handled": False, "reason": "integration missing"}
    await sync_integration_job(
        ctx,
        integration_id=integration["id"],
        user_id=integration["user_id"],
        oauth_account_id=integration["oauth_account_id"],
        provider_key=integration["provider"],
        calendar_id=integration["calendar_id"],
    )
    logger.info(
        "handle_notification channel=%s state=%s integration=%d",
        channel_id, resource_state, channel.integration_id,
    )
    return {"handled": True}


async def purge_old_notifications_cron(ctx: dict) -> dict:
    """Drop idempotency rows older than 7 days. Keeps the table bounded."""
    from sqlalchemy import delete, func

    async with async_session() as db:
        result = await db.execute(
            delete(CalendarSyncNotification).where(
                CalendarSyncNotification.received_at
                < func.now() - func.make_interval(7),
            ),
        )
        await db.commit()
        return {"deleted": result.rowcount or 0}


async def _load_event(db, event_id: int) -> CalendarEvent | None:
    result = await db.execute(
        select(CalendarEvent).where(CalendarEvent.id == event_id),
    )
    return result.scalar_one_or_none()


async def _push_to_integrations(db, event: CalendarEvent) -> int:
    # Phase 3 ships the push plumbing; integration lookup wires up in Phase 3.b
    # once calendar_integrations carries oauth_account_id. For now, callers
    # with pre-wired integrations invoke sync_orchestrator.push_trajectory_event
    # directly; this shim avoids a dead code path until then.
    _ = await db.execute(
        select(ExternalEventMapping).where(
            and_(
                ExternalEventMapping.trajectory_event_id == event.id,
                ExternalEventMapping.direction.in_(("outbound", "bidirectional")),
            ),
        ),
    )
    return 0


async def _load_channel(db, channel_id: str) -> CalendarWatchChannel | None:
    result = await db.execute(
        select(CalendarWatchChannel).where(CalendarWatchChannel.channel_id == channel_id),
    )
    return result.scalar_one_or_none()


async def _load_integration(db, integration_id: int) -> dict | None:
    # Phase 3.b extends CalendarIntegration with oauth_account_id / calendar_id;
    # this loader surfaces them uniformly to tasks. For now a stub for tests.
    _ = integration_id
    return None
