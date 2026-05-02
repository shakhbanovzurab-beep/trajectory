"""Side-job chat — thin layer over the existing Channel/ChannelMessage infra.

Each job gets a private Channel; the link lives in `side_job_conversations`.
Reuses ChannelMessage routes, WebSocket pub/sub and ChannelMessageReaction.
"""

from __future__ import annotations

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.channel import Channel
from app.models.side_job import SideJob
from app.models.side_job_dispute import SideJobConversation


def _slug(job_id: str) -> str:
    return f"sj-{job_id[:8]}"


async def get_or_create(db: AsyncSession, job: SideJob) -> tuple[Channel, SideJobConversation]:
    link = (
        await db.execute(
            select(SideJobConversation).where(SideJobConversation.side_job_id == job.id)
        )
    ).scalar_one_or_none()
    if link:
        channel = await db.get(Channel, link.channel_id)
        if channel:
            return channel, link
    channel = await _create_channel(db, job)
    link = SideJobConversation(side_job_id=job.id, channel_id=channel.id)
    db.add(link)
    await db.flush()
    return channel, link


async def _create_channel(db: AsyncSession, job: SideJob) -> Channel:
    slug = _slug(job.id)
    channel = (
        await db.execute(select(Channel).where(Channel.slug == slug))
    ).scalar_one_or_none()
    if channel:
        return channel
    channel = Channel(
        slug=slug,
        name=f"Подработка · {job.title[:60]}",
        description="Внутренний чат подработки",
        admin_only=False,
    )
    db.add(channel)
    await db.flush()
    return channel


async def find_existing(db: AsyncSession, job_id: str) -> SideJobConversation | None:
    return (
        await db.execute(
            select(SideJobConversation).where(SideJobConversation.side_job_id == job_id)
        )
    ).scalar_one_or_none()
