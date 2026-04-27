"""Reliable outbound webhook fan-out.

Replaces the in-request ``fire_webhooks`` path with a durable pipeline:
    1. insert a ``webhook_deliveries`` row (status=pending)
    2. enqueue ``deliver_webhook_job`` for ARQ to pick up
    3. the worker retries with tenacity exponential backoff, writes a
       ``dead_letters`` row after the budget is exhausted.

SSRF protection runs on enqueue — we never persist a payload targeting a
URL that already resolves to an internal range.
"""

from __future__ import annotations

import json
import logging
import uuid

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.webhook import OutboundWebhook, WebhookDelivery
from app.utils.url_safety import UnsafeURLError, require_safe_url
from app.workers.queue import enqueue

logger = logging.getLogger(__name__)


async def enqueue_event(
    db: AsyncSession,
    *,
    owner_id: str,
    event_type: str,
    payload: dict,
    event_id: str | None = None,
) -> int:
    """Fan out ``event_type`` to every active webhook owned by ``owner_id``."""
    hooks = await _load_hooks(db, owner_id=owner_id, event_type=event_type)
    if not hooks:
        return 0
    dispatched = 0
    eid = event_id or str(uuid.uuid4())
    for hook in hooks:
        try:
            require_safe_url(hook.url)
        except UnsafeURLError as exc:
            logger.info("Skipping unsafe webhook url=%s reason=%s", hook.url, exc)
            continue
        delivery = WebhookDelivery(
            webhook_id=hook.id,
            event_id=eid,
            event_type=event_type,
            payload=payload,
            status="pending",
        )
        db.add(delivery)
        await db.flush()
        await enqueue("deliver_webhook_job", str(delivery.id))
        dispatched += 1
    await db.commit()
    return dispatched


async def _load_hooks(
    db: AsyncSession, *, owner_id: str, event_type: str,
) -> list[OutboundWebhook]:
    result = await db.execute(
        select(OutboundWebhook).where(
            OutboundWebhook.owner_id == owner_id,
            OutboundWebhook.is_active.is_(True),
        ),
    )
    matches: list[OutboundWebhook] = []
    for hook in result.scalars().all():
        events = hook.events or []
        if event_type in events or "*" in events:
            matches.append(hook)
    return matches


def serialize_payload(payload: dict) -> bytes:
    """Utility: canonical JSON body so HMAC signatures are stable."""
    return json.dumps(payload, separators=(",", ":"), sort_keys=True).encode("utf-8")
