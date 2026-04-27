"""Per-event fan-out: render templates, pick configured channels, enqueue sends.

``dispatch(event_type, company_id, context, attachments)`` queries
``notification_routes`` for this event × company, renders the template once
per target channel, and enqueues ``deliver_notification_job`` for each.
ARQ handles retry/backoff; a broken channel never blocks the others.
"""

from __future__ import annotations

import base64
import logging
from dataclasses import dataclass
from typing import Any

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.notification_channel import NotificationChannel, NotificationRoute
from app.services import crypto_service
from app.services.notifications.base import MessageAttachment
from app.services.notifications.renderer import render
from app.workers.queue import enqueue

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class DispatchJob:
    """One fan-out target — what the ARQ worker will act on."""

    channel_id: str
    channel_type: str
    template: str
    context: dict
    config: dict
    attachments_b64: tuple[tuple[str, str, str], ...]  # (filename, content_type, b64)


async def dispatch(
    db: AsyncSession,
    *,
    event_type: str,
    company_id: int,
    template: str,
    context: dict,
    attachments: tuple[MessageAttachment, ...] = (),
) -> int:
    """Enqueue one ARQ job per matching active channel. Returns the fan-out width."""
    routes = await _load_routes(db, event_type=event_type, company_id=company_id)
    if not routes:
        logger.info(
            "No notification routes for event=%s company=%s", event_type, company_id,
        )
        return 0
    attachments_b64 = _pack_attachments(attachments)
    count = 0
    for route in routes:
        channel = await _load_channel(db, route.channel_id)
        if channel is None or not channel.is_active:
            continue
        config = _decrypt_config(channel)
        payload = DispatchJob(
            channel_id=str(channel.id),
            channel_type=channel.channel_type,
            template=route.template_override or template,
            context=context,
            config=config,
            attachments_b64=attachments_b64,
        )
        await enqueue(
            "deliver_notification_job",
            payload.channel_id,
            payload.channel_type,
            payload.template,
            payload.context,
            payload.config,
            list(payload.attachments_b64),
        )
        count += 1
    return count


async def render_for(
    *,
    channel_type: str,
    template: str,
    context: dict,
    attachments_b64: tuple[tuple[str, str, str], ...],
):
    """Worker-side helper: decode attachments, render the template."""
    attachments = tuple(
        MessageAttachment(
            filename=name,
            content_type=ctype,
            data=base64.b64decode(data_b64),
        )
        for name, ctype, data_b64 in attachments_b64
    )
    return render(
        template_name=template,
        context=context,
        channel_type=channel_type,
        attachments=attachments,
    )


async def _load_routes(
    db: AsyncSession, *, event_type: str, company_id: int,
) -> list[NotificationRoute]:
    result = await db.execute(
        select(NotificationRoute).where(
            NotificationRoute.event_type == event_type,
            NotificationRoute.company_id == company_id,
        ),
    )
    return list(result.scalars().all())


async def _load_channel(
    db: AsyncSession, channel_id: Any,
) -> NotificationChannel | None:
    result = await db.execute(
        select(NotificationChannel).where(NotificationChannel.id == channel_id),
    )
    return result.scalar_one_or_none()


def _decrypt_config(channel: NotificationChannel) -> dict:
    if not channel.config_enc:
        return {}
    import json

    payload = crypto_service.decrypt_str(bytes(channel.config_enc))
    try:
        data = json.loads(payload)
    except ValueError:
        logger.warning("Malformed notification channel config id=%s", channel.id)
        return {}
    return data if isinstance(data, dict) else {}


def _pack_attachments(
    attachments: tuple[MessageAttachment, ...],
) -> tuple[tuple[str, str, str], ...]:
    return tuple(
        (att.filename, att.content_type, base64.b64encode(att.data).decode("ascii"))
        for att in attachments
    )
