"""Channel read-state and member search endpoints.

Extracted from channels.py to keep that file under the large-file threshold.
"""
from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.channel import Channel, ChannelMessage, ChannelRead
from app.models.user import User
from app.services.auth_service import get_current_user
from app.utils.sql import escape_like

router = APIRouter(prefix="/channels", tags=["channels"])


@router.get("/{slug}/read-state")
async def get_channel_read_state(
    slug: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    chan_q = await db.execute(select(Channel.id).where(Channel.slug == slug))
    channel_id = chan_q.scalar_one_or_none()
    if not channel_id:
        raise HTTPException(status_code=404, detail="Channel not found")
    q = await db.execute(
        select(ChannelRead.last_read_message_id).where(
            ChannelRead.user_id == user.id,
            ChannelRead.channel_id == channel_id,
        )
    )
    last_id = q.scalar_one_or_none()
    return {"last_read_message_id": last_id}


@router.post("/{slug}/read")
async def mark_channel_read(
    slug: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    chan_q = await db.execute(select(Channel.id).where(Channel.slug == slug))
    channel_id = chan_q.scalar_one_or_none()
    if not channel_id:
        raise HTTPException(status_code=404, detail="Channel not found")
    max_q = await db.execute(
        select(func.max(ChannelMessage.id)).where(ChannelMessage.channel_id == channel_id)
    )
    last_id = max_q.scalar() or 0
    stmt = pg_insert(ChannelRead).values(
        user_id=user.id, channel_id=channel_id, last_read_message_id=last_id,
    ).on_conflict_do_update(
        index_elements=["user_id", "channel_id"],
        set_={"last_read_message_id": last_id, "updated_at": func.now()},
    )
    await db.execute(stmt)
    await db.commit()
    return {"ok": True, "last_read_message_id": last_id}


@router.get("/{slug}/members/search")
async def search_channel_members(
    slug: str,
    q: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    from app.api.channels import _check_channel_ban

    if not q or len(q) > 30:
        return []
    chan_q = await db.execute(select(Channel.id).where(Channel.slug == slug))
    channel_id = chan_q.scalar_one_or_none()
    if not channel_id:
        raise HTTPException(status_code=404, detail="Channel not found")
    await _check_channel_ban(db, channel_id, user.id)
    pattern = f"{escape_like(q)}%"
    sub = (
        select(User.id, User.username, User.name, User.avatar_url)
        .join(ChannelMessage, ChannelMessage.sender_id == User.id)
        .where(
            ChannelMessage.channel_id == channel_id,
            User.username.isnot(None),
            User.username.ilike(pattern, escape="\\"),
        )
        .distinct()
        .subquery()
    )
    rows = await db.execute(
        select(sub.c.id, sub.c.username, sub.c.name, sub.c.avatar_url)
        .order_by((sub.c.id == user.id), sub.c.username)
        .limit(20)
    )
    return [
        {"user_id": uid, "username": uname, "name": name, "avatar_url": avatar}
        for uid, uname, name, avatar in rows.fetchall()
    ]
