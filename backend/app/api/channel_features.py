"""Channel features: search, mute, broadcast scheduling/blocking, live streams."""

import json
from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import select, delete
from sqlalchemy.sql import func
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.utils.sql import escape_like
from app.models.user import User
from app.models.channel import (
    Channel, ChannelAdmin, ChannelMessage, ChannelMute,
    ScheduledBroadcast, BroadcastBlock, BroadcastSession,
)
from app.services.auth_service import get_current_user
from app.config import settings

router = APIRouter(prefix="/channels", tags=["channels"])


@router.get("/{slug}/search")
async def search_channel_messages(
    slug: str,
    q: str = "",
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Search messages in a channel by text query."""
    if not q.strip():
        return []
    ch_r = await db.execute(select(Channel).where(Channel.slug == slug))
    channel = ch_r.scalar_one_or_none()
    if not channel:
        raise HTTPException(status_code=404, detail="Channel not found")
    from app.api.channels import _build_messages_batch, visible_to_user

    query = (
        select(ChannelMessage)
        .where(
            ChannelMessage.channel_id == channel.id,
            ChannelMessage.text.ilike(f"%{escape_like(q)}%"),
            visible_to_user(user.id),
        )
        .order_by(ChannelMessage.id.desc())
        .limit(50)
    )
    result = await db.execute(query)
    messages = list(result.scalars().all())
    sender_ids = list({m.sender_id for m in messages})
    senders = {}
    if sender_ids:
        sr = await db.execute(select(User).where(User.id.in_(sender_ids)))
        for s in sr.scalars().all():
            senders[s.id] = s
    return await _build_messages_batch(messages, senders, user.id, db)


class MuteBody(BaseModel):
    muted: bool


@router.post("/{slug}/mute")
async def toggle_mute(
    slug: str,
    body: MuteBody,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Toggle mute for a channel."""
    ch_r = await db.execute(select(Channel).where(Channel.slug == slug))
    channel = ch_r.scalar_one_or_none()
    if not channel:
        raise HTTPException(status_code=404, detail="Channel not found")
    if body.muted:
        existing = await db.execute(
            select(ChannelMute).where(
                ChannelMute.channel_id == channel.id, ChannelMute.user_id == user.id,
            )
        )
        if not existing.scalar_one_or_none():
            db.add(ChannelMute(channel_id=channel.id, user_id=user.id))
            await db.commit()
    else:
        await db.execute(
            delete(ChannelMute).where(
                ChannelMute.channel_id == channel.id, ChannelMute.user_id == user.id,
            )
        )
        await db.commit()
    return {"muted": body.muted}


@router.get("/{slug}/mute")
async def get_mute_status(
    slug: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Check if current user has muted this channel."""
    ch_r = await db.execute(select(Channel).where(Channel.slug == slug))
    channel = ch_r.scalar_one_or_none()
    if not channel:
        raise HTTPException(status_code=404, detail="Channel not found")
    row = await db.execute(
        select(ChannelMute).where(
            ChannelMute.channel_id == channel.id, ChannelMute.user_id == user.id,
        )
    )
    return {"muted": row.scalar_one_or_none() is not None}


@router.get("/{slug}/broadcast-token")
async def get_broadcast_token(
    slug: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Generate a LiveKit token for channel broadcast room."""
    from livekit.api import AccessToken, VideoGrants

    # Check block
    ch_r = await db.execute(select(Channel).where(Channel.slug == slug))
    channel = ch_r.scalar_one_or_none()
    if channel:
        block = await db.execute(
            select(BroadcastBlock).where(BroadcastBlock.channel_id == channel.id)
        )
        if block.scalar_one_or_none():
            raise HTTPException(status_code=403, detail="Трансляция заблокирована администратором")

    room_id = f"channel-broadcast-{slug}"
    grant = VideoGrants(room_join=True, room=room_id)
    token = (
        AccessToken(settings.livekit_api_key, settings.livekit_api_secret)
        .with_identity(user.id)
        .with_name(user.name or user.email or "User")
        .with_grants(grant)
    )
    return {"token": token.to_jwt(), "room": room_id, "url": settings.livekit_url}


class ScheduleBroadcastBody(BaseModel):
    title: str
    scheduled_at: str


@router.post("/{slug}/broadcast-schedule")
async def schedule_broadcast(
    slug: str,
    body: ScheduleBroadcastBody,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Schedule a future broadcast."""
    ch_r = await db.execute(select(Channel).where(Channel.slug == slug))
    channel = ch_r.scalar_one_or_none()
    if not channel:
        raise HTTPException(status_code=404, detail="Channel not found")
    dt = datetime.fromisoformat(body.scheduled_at.replace("Z", "+00:00"))
    if dt.tzinfo is not None:
        dt = dt.astimezone(timezone.utc).replace(tzinfo=None)
    sb = ScheduledBroadcast(
        channel_id=channel.id, user_id=user.id,
        title=body.title, scheduled_at=dt,
    )
    db.add(sb)
    await db.commit()
    await db.refresh(sb)
    await _notify_scheduled_broadcast(channel, user, sb, db)
    return {"id": sb.id, "title": sb.title,
            "scheduled_at": sb.scheduled_at.isoformat() + "Z"}


async def _notify_scheduled_broadcast(
    channel: Channel, user: User, sb: ScheduledBroadcast, db: AsyncSession,
) -> None:
    """Post a special broadcast-card message with a Join button."""
    payload = {
        "id": sb.id,
        "title": sb.title,
        "scheduled_at": sb.scheduled_at.isoformat() + "Z",
    }
    text = "__BROADCAST__" + json.dumps(payload, ensure_ascii=False)
    msg = ChannelMessage(channel_id=channel.id, sender_id=user.id, text=text)
    db.add(msg)
    await db.commit()
    await db.refresh(msg)
    from app.api.channels import _build_single_message
    from app.api.ws import broadcast_channel_message
    resp = await _build_single_message(msg, user, user.id, db)
    await broadcast_channel_message(channel.slug, resp, user.id)


@router.get("/{slug}/broadcast-schedule")
async def list_scheduled_broadcasts(
    slug: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List upcoming scheduled broadcasts."""
    ch_r = await db.execute(select(Channel).where(Channel.slug == slug))
    channel = ch_r.scalar_one_or_none()
    if not channel:
        raise HTTPException(status_code=404, detail="Channel not found")
    rows = await db.execute(
        select(ScheduledBroadcast, User.name)
        .join(User, ScheduledBroadcast.user_id == User.id)
        .where(ScheduledBroadcast.channel_id == channel.id, ScheduledBroadcast.scheduled_at > func.now())
        .order_by(ScheduledBroadcast.scheduled_at)
    )
    return [
        {"id": sb.id, "title": sb.title,
         "scheduled_at": sb.scheduled_at.isoformat() + "Z",
         "user_name": name}
        for sb, name in rows.fetchall()
    ]


@router.delete("/{slug}/broadcast-schedule/{broadcast_id}")
async def delete_scheduled_broadcast(
    slug: str,
    broadcast_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Delete a scheduled broadcast (owner or admin)."""
    sb = (await db.execute(
        select(ScheduledBroadcast).where(ScheduledBroadcast.id == broadcast_id)
    )).scalar_one_or_none()
    if not sb:
        raise HTTPException(status_code=404, detail="Not found")
    if sb.user_id != user.id and not user.is_admin:
        raise HTTPException(status_code=403, detail="Forbidden")
    await db.delete(sb)
    await db.commit()
    return {"ok": True}


@router.get("/{slug}/broadcast-block")
async def get_broadcast_block(
    slug: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Check if broadcast is blocked for a channel."""
    ch_r = await db.execute(select(Channel).where(Channel.slug == slug))
    channel = ch_r.scalar_one_or_none()
    if not channel:
        raise HTTPException(status_code=404, detail="Channel not found")
    row = await db.execute(
        select(BroadcastBlock).where(BroadcastBlock.channel_id == channel.id)
    )
    block = row.scalar_one_or_none()
    if block:
        return {"blocked": True, "reason": block.reason}
    return {"blocked": False, "reason": None}


# ── Live Stream endpoints ──────────────────────────────


class LiveStreamStartBody(BaseModel):
    title: str
    source_type: str = "device"  # "device" | "rtmp"


async def _get_channel_or_404(slug: str, db: AsyncSession) -> Channel:
    row = await db.execute(select(Channel).where(Channel.slug == slug))
    channel = row.scalar_one_or_none()
    if not channel:
        raise HTTPException(status_code=404, detail="Channel not found")
    return channel


async def _get_active_session(channel_id: int, db: AsyncSession):
    row = await db.execute(
        select(BroadcastSession).where(
            BroadcastSession.channel_id == channel_id,
            BroadcastSession.status == "live",
        )
    )
    return row.scalar_one_or_none()


async def _is_channel_admin(channel_id: int, user: User, db: AsyncSession) -> bool:
    """Check if user is global admin or channel-level admin."""
    if user.is_admin:
        return True
    row = await db.execute(
        select(ChannelAdmin).where(
            ChannelAdmin.channel_id == channel_id,
            ChannelAdmin.user_id == user.id,
        )
    )
    return row.scalar_one_or_none() is not None


@router.post("/{slug}/live-stream/start")
async def start_live_stream(
    slug: str,
    body: LiveStreamStartBody,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Start a live stream in the channel (channel admin or global admin)."""
    channel = await _get_channel_or_404(slug, db)
    if not await _is_channel_admin(channel.id, user, db):
        raise HTTPException(status_code=403, detail="Only channel admins can start streams")
    existing = await _get_active_session(channel.id, db)
    if existing:
        raise HTTPException(status_code=409, detail="A stream is already live")

    room_name = f"live-{slug}-{datetime.utcnow().strftime('%Y%m%d%H%M%S')}"
    session = BroadcastSession(
        channel_id=channel.id, host_id=user.id,
        title=body.title, source_type=body.source_type,
        livekit_room_name=room_name,
    )
    rtmp_info: dict | None = None
    if body.source_type == "rtmp":
        from app.services.livekit_service import create_rtmp_ingress
        rtmp_info = await create_rtmp_ingress(room_name, user.name or "Host")
        session.ingress_id = rtmp_info["ingress_id"]
        session.rtmp_url = rtmp_info["rtmp_url"]
        session.stream_key = rtmp_info["stream_key"]

    db.add(session)
    await db.commit()
    await db.refresh(session)
    await _notify_stream_started(slug, session, user)
    result = _session_to_dict(session, user.name or "Host")
    if rtmp_info:
        result["rtmp_url"] = rtmp_info["rtmp_url"]
        result["stream_key"] = rtmp_info["stream_key"]
    return result


@router.post("/{slug}/live-stream/end")
async def end_live_stream(
    slug: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """End the active live stream (host or admin only)."""
    channel = await _get_channel_or_404(slug, db)
    session = await _get_active_session(channel.id, db)
    if not session:
        raise HTTPException(status_code=404, detail="No active stream")
    is_ca = await _is_channel_admin(channel.id, user, db)
    if session.host_id != user.id and not is_ca:
        raise HTTPException(status_code=403, detail="Forbidden")

    session.status = "ended"
    session.ended_at = datetime.utcnow()
    if session.ingress_id:
        from app.services.livekit_service import delete_ingress
        await delete_ingress(session.ingress_id)
    if session.recording_egress_id:
        from app.services.livekit_service import stop_recording
        await stop_recording(session.recording_egress_id)
    await db.commit()
    await _notify_stream_ended(slug, session.id)
    return {"ok": True}


@router.get("/{slug}/live-stream/token")
async def get_live_stream_token(
    slug: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get a LiveKit token for the active stream (role-based)."""
    channel = await _get_channel_or_404(slug, db)
    session = await _get_active_session(channel.id, db)
    if not session:
        raise HTTPException(status_code=404, detail="No active stream")

    is_host = session.host_id == user.id
    from app.services.livekit_service import generate_broadcast_token
    token = generate_broadcast_token(
        session.livekit_room_name, user.id,
        user.name or "User", is_host=is_host,
    )
    return {
        "token": token, "room": session.livekit_room_name,
        "url": settings.livekit_url, "is_host": is_host,
        "session_id": session.id,
    }


@router.get("/{slug}/live-stream/status")
async def get_live_stream_status(
    slug: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Check if a live stream is active in this channel."""
    channel = await _get_channel_or_404(slug, db)
    session = await _get_active_session(channel.id, db)
    if not session:
        return {"active": False, "session": None}
    host_row = await db.execute(select(User.name).where(User.id == session.host_id))
    host_name = host_row.scalar_one_or_none() or "Host"
    return {"active": True, "session": _session_to_dict(session, host_name)}


@router.get("/{slug}/is-channel-admin")
async def check_channel_admin(
    slug: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Check if the current user is a channel admin."""
    channel = await _get_channel_or_404(slug, db)
    is_admin = await _is_channel_admin(channel.id, user, db)
    return {"is_channel_admin": is_admin}


@router.post("/{slug}/live-stream/{session_id}/promote")
async def promote_speaker(
    slug: str,
    session_id: int,
    user_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Promote a viewer to speaker (host only)."""
    channel = await _get_channel_or_404(slug, db)
    session = await _get_active_session(channel.id, db)
    if not session or session.id != session_id:
        raise HTTPException(status_code=404, detail="Session not found")
    if session.host_id != user.id:
        raise HTTPException(status_code=403, detail="Only host can promote")
    from app.services.livekit_service import update_participant_publish
    await update_participant_publish(
        session.livekit_room_name, user_id, can_publish=True,
    )
    return {"ok": True}


@router.post("/{slug}/live-stream/{session_id}/demote")
async def demote_speaker(
    slug: str,
    session_id: int,
    user_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Demote a speaker back to viewer (host only)."""
    channel = await _get_channel_or_404(slug, db)
    session = await _get_active_session(channel.id, db)
    if not session or session.id != session_id:
        raise HTTPException(status_code=404, detail="Session not found")
    if session.host_id != user.id:
        raise HTTPException(status_code=403, detail="Only host can demote")
    from app.services.livekit_service import update_participant_publish
    await update_participant_publish(
        session.livekit_room_name, user_id, can_publish=False,
    )
    return {"ok": True}


@router.post("/{slug}/live-stream/viewer-update")
async def update_viewer_count(
    slug: str,
    count: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Update viewer count (called by host client periodically)."""
    channel = await _get_channel_or_404(slug, db)
    session = await _get_active_session(channel.id, db)
    if not session:
        return {"ok": False}
    if session.host_id != user.id:
        raise HTTPException(status_code=403, detail="Only host can update viewer count")
    session.viewer_count = count
    if count > session.peak_viewers:
        session.peak_viewers = count
    await db.commit()
    return {"ok": True}


@router.get("/{slug}/live-stream/history")
async def list_broadcast_history(
    slug: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List past broadcast sessions for a channel."""
    channel = await _get_channel_or_404(slug, db)
    rows = await db.execute(
        select(BroadcastSession, User.name)
        .join(User, BroadcastSession.host_id == User.id)
        .where(
            BroadcastSession.channel_id == channel.id,
            BroadcastSession.status == "ended",
        )
        .order_by(BroadcastSession.started_at.desc())
        .limit(50)
    )
    return [_session_to_dict(s, name) for s, name in rows.fetchall()]


def _session_to_dict(session: BroadcastSession, host_name: str) -> dict:
    return {
        "id": session.id, "title": session.title,
        "status": session.status, "source_type": session.source_type,
        "host_name": host_name,
        "viewer_count": session.viewer_count,
        "peak_viewers": session.peak_viewers,
        "started_at": session.started_at.isoformat() if session.started_at else None,
        "ended_at": session.ended_at.isoformat() if session.ended_at else None,
        "recording_url": session.recording_url,
    }


async def _notify_stream_started(
    slug: str, session: BroadcastSession, host: User,
) -> None:
    from app.api.ws import manager
    await manager.broadcast_all({
        "type": "broadcast_live_started",
        "channel_slug": slug,
        "session": {
            "id": session.id, "title": session.title,
            "host_name": host.name or "Host",
            "source_type": session.source_type,
        },
    })


async def _notify_stream_ended(slug: str, session_id: int) -> None:
    from app.api.ws import manager
    await manager.broadcast_all({
        "type": "broadcast_live_ended",
        "channel_slug": slug,
        "session_id": session_id,
    })
