"""REST API for direction-based channels (Telegram-like group chats)."""

import json
import logging
import os
import subprocess
import tempfile
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File, Form
from pydantic import BaseModel
from sqlalchemy import select, func, delete, or_
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.models.channel import Channel, ChannelMessage, ChannelMessageReaction, ChannelBan, ChannelRead, PollVote
from app.models.side_job_dispute import SideJobConversation
from app.services.auth_service import get_current_user
from app.services import s3_service
from app.services.moderation_service import moderate
from app.config import settings

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/channels", tags=["channels"])


def visible_to_user(user_id: str):
    """SQL predicate: message is public OR addressed to this user."""
    return or_(
        ChannelMessage.visible_only_to_user_id.is_(None),
        ChannelMessage.visible_only_to_user_id == user_id,
    )


async def _check_channel_ban(db: AsyncSession, channel_id: int, user_id: str):
    """Raise 403 if user is banned from this channel."""
    ban = (
        await db.execute(select(ChannelBan).where(ChannelBan.channel_id == channel_id, ChannelBan.user_id == user_id))
    ).scalar_one_or_none()
    if ban:
        raise HTTPException(status_code=403, detail="Вы заблокированы в этом сообществе")


def _probe_duration_seconds(input_bytes: bytes, suffix: str = ".webm") -> int | None:
    """Run ffprobe on the blob and return real duration (seconds, rounded).

    Returns None if ffprobe is not available or duration cannot be parsed.
    Используется, чтобы не доверять клиентскому таймеру: window.setInterval
    в фоне дросселируется и присылает заниженное значение для длинных записей.
    """
    path = None
    try:
        with tempfile.NamedTemporaryFile(suffix=suffix, delete=False) as fh:
            fh.write(input_bytes)
            path = fh.name
        cmd = [
            "ffprobe", "-v", "error", "-show_entries", "format=duration",
            "-of", "default=noprint_wrappers=1:nokey=1", path,
        ]
        result = subprocess.run(cmd, capture_output=True, timeout=15)
        if result.returncode != 0:
            return None
        raw = result.stdout.decode(errors="replace").strip()
        if not raw or raw.upper() == "N/A":
            return None
        return max(1, round(float(raw)))
    except Exception as exc:
        logger.debug("ffprobe failed: %s", exc)
        return None
    finally:
        if path:
            try:
                os.unlink(path)
            except Exception as exc:
                logger.debug("Failed to remove temp file %s", path, exc_info=exc)


def _transcode_to_mp4(input_bytes: bytes, is_audio_only: bool) -> tuple[bytes, str] | None:
    """Transcode webm to mp4/m4a for Safari compatibility. Returns (data, content_type) or None."""
    try:
        with tempfile.NamedTemporaryFile(suffix=".webm", delete=False) as inp:
            inp.write(input_bytes)
            inp_path = inp.name

        if is_audio_only:
            out_path = inp_path.replace(".webm", ".m4a")
            cmd = [
                "ffmpeg",
                "-y",
                "-i",
                inp_path,
                "-c:a",
                "aac",
                "-b:a",
                "128k",
                "-movflags",
                "+faststart",
                out_path,
            ]
            ct = "audio/mp4"
        else:
            out_path = inp_path.replace(".webm", ".mp4")
            cmd = [
                "ffmpeg",
                "-y",
                "-i",
                inp_path,
                "-c:v",
                "libx264",
                "-preset",
                "fast",
                "-crf",
                "28",
                "-c:a",
                "aac",
                "-b:a",
                "128k",
                "-movflags",
                "+faststart",
                "-pix_fmt",
                "yuv420p",
                out_path,
            ]
            ct = "video/mp4"

        result = subprocess.run(cmd, capture_output=True, timeout=120)
        if result.returncode != 0:
            logger.warning("ffmpeg failed: %s", result.stderr.decode(errors="replace")[:500])
            return None

        with open(out_path, "rb") as f:
            data = f.read()

        return data, ct
    except Exception as e:
        logger.warning("Transcode failed: %s", e)
        return None
    finally:
        for p in [inp_path, out_path]:
            try:
                os.unlink(p)
            except Exception as exc:
                logger.debug("Failed to remove temp file %s", p, exc_info=exc)


AUDIO_EXT_MAP = {
    "audio/webm": ".webm", "audio/webm;codecs=opus": ".webm",
    "audio/mp4": ".m4a", "audio/ogg": ".ogg",
    "video/webm": ".webm", "video/webm;codecs=vp9,opus": ".webm",
    "video/webm;codecs=vp8,opus": ".webm", "video/mp4": ".mp4",
}


async def _read_and_transcode(file: UploadFile, message_type: str) -> tuple[bytes, str, str]:
    content = await file.read()
    if len(content) > 20 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File too large (max 20MB)")
    filename = file.filename or "file"
    content_type = file.content_type or "application/octet-stream"
    if message_type in ("voice", "video_note") and "webm" in content_type:
        is_audio = message_type == "voice"
        transcoded = _transcode_to_mp4(content, is_audio)
        if transcoded:
            content, content_type = transcoded
            filename = os.path.splitext(filename)[0] + (".m4a" if is_audio else ".mp4")
    return content, filename, content_type


async def _read_transcode_probe(
    file: UploadFile, message_type: str,
) -> tuple[bytes, str, str, int | None]:
    """Read upload, probe real duration (via ffprobe) before transcode, then transcode."""
    raw_bytes = await file.read()
    if len(raw_bytes) > 20 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File too large (max 20MB)")
    raw_ct = file.content_type or "application/octet-stream"
    probed: int | None = None
    if message_type in ("voice", "video_note"):
        probed = _probe_duration_seconds(
            raw_bytes, ".webm" if "webm" in raw_ct else ".mp4",
        )
    content = raw_bytes
    filename = file.filename or "file"
    content_type = raw_ct
    if message_type in ("voice", "video_note") and "webm" in content_type:
        is_audio = message_type == "voice"
        transcoded = _transcode_to_mp4(content, is_audio)
        if transcoded:
            content, content_type = transcoded
            filename = os.path.splitext(filename)[0] + (".m4a" if is_audio else ".mp4")
    return content, filename, content_type, probed


async def _upload_to_s3(content: bytes, filename: str, content_type: str, prefix: str, message_type: str, thumbnail=None) -> tuple[str, str | None]:
    import uuid
    unique_id = uuid.uuid4().hex[:8]
    safe_name = quote(filename, safe=".-_")
    s3_key = f"{prefix}/{unique_id}_{safe_name}"
    try:
        client, bucket = s3_service._client_and_bucket()
        s3_extra = {"CacheControl": "public, max-age=31536000, immutable"}
        try:
            client.put_object(
                Bucket=bucket, Key=s3_key, Body=content,
                ContentType=content_type, ContentDisposition=f'inline; filename="{quote(filename)}"',
                ACL="public-read", **s3_extra,
            )
        except Exception:
            client.put_object(
                Bucket=bucket, Key=s3_key, Body=content,
                ContentType=content_type, ContentDisposition=f'inline; filename="{quote(filename)}"',
                **s3_extra,
            )
    except Exception:
        logger.exception("S3 upload failed")
        raise HTTPException(status_code=500, detail="File upload failed")
    thumbnail_s3_key = None
    if thumbnail and message_type == "video_note":
        try:
            thumb_content = await thumbnail.read()
            thumbnail_s3_key = f"{prefix}/{unique_id}_thumb.jpg"
            client, bucket = s3_service._client_and_bucket()
            client.put_object(Bucket=bucket, Key=thumbnail_s3_key, Body=thumb_content, ContentType="image/jpeg", ACL="public-read")
        except Exception:
            logger.warning("Failed to upload video thumbnail")
    return s3_key, thumbnail_s3_key


# ---------- schemas ----------


class SendMessageRequest(BaseModel):
    text: str | None = None
    reply_to_id: int | None = None


class CheckMessageRequest(BaseModel):
    text: str


class ReactionRequest(BaseModel):
    emoji: str


class ChannelResponse(BaseModel):
    id: int
    slug: str
    name: str
    description: str | None
    admin_only: bool = False
    member_count: int = 0
    last_message: str | None = None
    last_message_at: str | None = None


class ReactionData(BaseModel):
    emoji: str
    count: int
    reacted: bool


class MessageResponse(BaseModel):
    id: int
    channel_id: int
    sender_id: str
    sender_name: str
    sender_avatar: str | None
    text: str | None
    message_type: str = "text"
    file_url: str | None
    file_name: str | None
    file_size: int | None
    file_content_type: str | None
    duration: int | None = None
    waveform_data: list[float] | None = None
    thumbnail_url: str | None = None
    transcription: str | None = None
    reply_to_id: int | None
    reply_preview: str | None = None
    reactions: list[ReactionData]
    is_mine: bool
    created_at: str | None


# ---------- helpers ----------


def _safe_presigned_url(s3_key: str | None) -> str | None:
    if not s3_key:
        return None
    try:
        return s3_service.generate_public_url(s3_key)
    except Exception as exc:
        logger.debug("Failed to generate URL for %s", s3_key, exc_info=exc)
        return None


def _safe_parse_json(raw: str | None) -> list | dict | None:
    if not raw:
        return None
    try:
        return json.loads(raw)
    except Exception:
        return None


async def _load_reactions(db: AsyncSession, msg_ids: list[int], current_user_id: str) -> dict[int, list[dict]]:
    from sqlalchemy import case, literal
    reaction_q = (
        select(
            ChannelMessageReaction.message_id, ChannelMessageReaction.emoji,
            func.count().label("cnt"),
            func.sum(case((ChannelMessageReaction.user_id == current_user_id, literal(1)), else_=literal(0))).label("user_reacted"),
        )
        .where(ChannelMessageReaction.message_id.in_(msg_ids))
        .group_by(ChannelMessageReaction.message_id, ChannelMessageReaction.emoji)
    )
    reactions_map: dict[int, list[dict]] = {}
    for mid, emoji, cnt, user_reacted in (await db.execute(reaction_q)).fetchall():
        reactions_map.setdefault(mid, []).append({"emoji": emoji, "count": cnt, "reacted": bool(user_reacted and user_reacted > 0)})
    return reactions_map


async def _load_reply_previews(
    db: AsyncSession, messages: list, current_user_id: str,
) -> dict[int, str]:
    reply_ids = [m.reply_to_id for m in messages if m.reply_to_id]
    if not reply_ids:
        return {}
    rr = await db.execute(
        select(ChannelMessage.id, ChannelMessage.text).where(
            ChannelMessage.id.in_(reply_ids),
            visible_to_user(current_user_id),
        )
    )
    return {rid: rtxt[:100] for rid, rtxt in rr.fetchall() if rtxt}


def _msg_to_dict(msg, sender, reactions_map, reply_map, current_user_id) -> dict:
    name_override = getattr(msg, "sender_name_override", None)
    return {
        "id": msg.id, "channel_id": msg.channel_id, "sender_id": msg.sender_id,
        "sender_name": name_override or (sender.name if sender else "Удалён"),
        "sender_avatar": None if name_override else (sender.avatar_url if sender else None),
        "text": msg.text, "message_type": msg.message_type or "text",
        "file_url": _safe_presigned_url(msg.file_url),
        "file_name": msg.file_name, "file_size": msg.file_size,
        "file_content_type": msg.file_content_type,
        "duration": msg.duration,
        "waveform_data": _safe_parse_json(msg.waveform_data),
        "thumbnail_url": _safe_presigned_url(msg.thumbnail_url),
        "transcription": msg.transcription,
        "reply_to_id": msg.reply_to_id,
        "reply_preview": reply_map.get(msg.reply_to_id) if msg.reply_to_id else None,
        "reactions": reactions_map.get(msg.id, []),
        "is_mine": msg.sender_id == current_user_id,
        "mentions": list(msg.mentions or []),
        "created_at": msg.created_at.isoformat() if msg.created_at else None,
    }


async def _build_messages_batch(
    messages: list[ChannelMessage], senders: dict[str, User], current_user_id: str, db: AsyncSession,
) -> list[dict]:
    """Build MessageResponse dicts for a batch of messages in minimal queries."""
    if not messages:
        return []
    msg_ids = [m.id for m in messages]
    reactions_map = await _load_reactions(db, msg_ids, current_user_id)
    reply_map = await _load_reply_previews(db, messages, current_user_id)
    return [_msg_to_dict(msg, senders.get(msg.sender_id), reactions_map, reply_map, current_user_id) for msg in messages]


async def _build_single_message(
    msg: ChannelMessage,
    sender: User,
    current_user_id: str,
    db: AsyncSession,
) -> dict:
    """Build a single MessageResponse (for send/upload endpoints)."""
    results = await _build_messages_batch([msg], {msg.sender_id: sender}, current_user_id, db)
    return results[0]


def _format_last_message(text: str | None) -> str:
    if not text:
        return "[файл]"
    if text.startswith("__POLL__"):
        return "📊 Опрос"
    if text.startswith("__LOCATION__"):
        return "📍 Местоположение"
    if text.startswith("__VACANCY__"):
        return "💼 Вакансия"
    return text[:80]


# ---------- endpoints ----------


@router.post("/check")
async def check_message(
    req: CheckMessageRequest,
    user: User = Depends(get_current_user),
):
    """Pre-check message text while user is typing (debounced from frontend).
    Result is cached so the actual send is instant."""
    if not req.text or not req.text.strip():
        return {"ok": True}
    if user.is_admin:
        return {"ok": True}
    violation = await moderate(req.text)
    return {"ok": violation is None}


@router.get("")
async def list_channels(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List community channels; side-job chats are private and excluded."""
    stmt = select(Channel).where(Channel.id.notin_(select(SideJobConversation.channel_id)))
    result = await db.execute(stmt.order_by(Channel.sort_order, Channel.id))
    channels = result.scalars().all()
    ch_ids = [ch.id for ch in channels]

    # Batch: member counts
    member_q = await db.execute(
        select(ChannelMessage.channel_id, func.count(func.distinct(ChannelMessage.sender_id)))
        .where(
            ChannelMessage.channel_id.in_(ch_ids),
            visible_to_user(user.id),
        )
        .group_by(ChannelMessage.channel_id)
    )
    member_counts = dict(member_q.fetchall())

    # Batch: last messages via lateral/window
    last_msg_q = await db.execute(
        select(
            ChannelMessage.channel_id,
            ChannelMessage.text,
            ChannelMessage.created_at,
        )
        .where(
            ChannelMessage.channel_id.in_(ch_ids),
            visible_to_user(user.id),
        )
        .distinct(ChannelMessage.channel_id)
        .order_by(ChannelMessage.channel_id, ChannelMessage.created_at.desc())
    )
    last_msgs = {row[0]: (row[1], row[2]) for row in last_msg_q.fetchall()}

    unread_counts = await _channel_unread_counts(db, ch_ids, user.id)

    response = []
    for ch in channels:
        last_row = last_msgs.get(ch.id)
        response.append(
            {
                "id": ch.id,
                "slug": ch.slug,
                "name": ch.name,
                "description": ch.description,
                "admin_only": ch.admin_only or False,
                "pinned_message": ch.pinned_message,
                "member_count": member_counts.get(ch.id, 0),
                "last_message": _format_last_message(last_row[0]) if last_row else None,
                "last_message_at": last_row[1].isoformat() if last_row and last_row[1] else None,
                "unread_count": unread_counts.get(ch.id, 0),
            }
        )
    return response


async def _channel_unread_counts(
    db: AsyncSession, channel_ids: list[int], user_id: str
) -> dict[int, int]:
    if not channel_ids:
        return {}

    rows = await db.execute(
        select(ChannelMessage.channel_id, func.count(ChannelMessage.id))
        .join(
            ChannelRead,
            (ChannelRead.channel_id == ChannelMessage.channel_id)
            & (ChannelRead.user_id == user_id),
        )
        .where(
            ChannelMessage.channel_id.in_(channel_ids),
            ChannelMessage.sender_id != user_id,
            ChannelRead.last_read_message_id.isnot(None),
            ChannelMessage.id > ChannelRead.last_read_message_id,
            visible_to_user(user_id),
        )
        .group_by(ChannelMessage.channel_id)
    )
    return {cid: int(cnt) for cid, cnt in rows.fetchall()}


@router.get("/{slug}/messages")
async def get_channel_messages(
    slug: str,
    limit: int = 50,
    before_id: int | None = None,
    around_id: int | None = None,
    tag: str | None = None,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get paginated messages for a channel (newest first, cursor-based)."""
    ch_r = await db.execute(select(Channel).where(Channel.slug == slug))
    channel = ch_r.scalar_one_or_none()
    if not channel:
        raise HTTPException(status_code=404, detail="Channel not found")

    if around_id:
        # Load messages around a specific message
        half = limit // 2
        q_before = (
            select(ChannelMessage)
            .where(
                ChannelMessage.channel_id == channel.id,
                ChannelMessage.id <= around_id,
                visible_to_user(user.id),
            )
            .order_by(ChannelMessage.id.desc())
            .limit(half + 1)
        )
        q_after = (
            select(ChannelMessage)
            .where(
                ChannelMessage.channel_id == channel.id,
                ChannelMessage.id > around_id,
                visible_to_user(user.id),
            )
            .order_by(ChannelMessage.id.asc())
            .limit(half)
        )
        before_r = await db.execute(q_before)
        after_r = await db.execute(q_after)
        messages = list(reversed(before_r.scalars().all())) + list(after_r.scalars().all())
    else:
        q = select(ChannelMessage).where(
            ChannelMessage.channel_id == channel.id,
            visible_to_user(user.id),
        )
        if tag:
            q = q.where(ChannelMessage.text.ilike(f"%#{tag}%"))
        if before_id:
            q = q.where(ChannelMessage.id < before_id)
        q = q.order_by(ChannelMessage.id.desc()).limit(min(limit, 100))

        result = await db.execute(q)
        messages = list(reversed(result.scalars().all()))

    # Fetch all senders in one query
    sender_ids = list({m.sender_id for m in messages})
    senders = {}
    if sender_ids:
        sr = await db.execute(select(User).where(User.id.in_(sender_ids)))
        for s in sr.scalars().all():
            senders[s.id] = s

    # Build all responses in batch (2 queries instead of N*3)
    return await _build_messages_batch(messages, senders, user.id, db)


@router.post("/{slug}/messages")
async def send_message(
    slug: str,
    req: SendMessageRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Send a text message to a channel."""
    if not req.text or not req.text.strip():
        raise HTTPException(status_code=400, detail="Empty message")

    ch_r = await db.execute(select(Channel).where(Channel.slug == slug))
    channel = ch_r.scalar_one_or_none()
    if not channel:
        raise HTTPException(status_code=404, detail="Channel not found")

    if channel.admin_only and not user.is_admin:
        raise HTTPException(status_code=403, detail="Only admins can post in this channel")
    await _check_channel_ban(db, channel.id, user.id)

    # Bot command dispatch (before moderation)
    from app.api.channel_bots import try_bot_dispatch
    bot_resp = await try_bot_dispatch(slug, channel, user, req.text, req.reply_to_id, db)
    if bot_resp is not None:
        return bot_resp

    # Content moderation (skip for admins)
    if not user.is_admin:
        violation = await moderate(req.text)
        if violation:
            raise HTTPException(
                status_code=400,
                detail="Сообщение содержит недопустимый контент и было заблокировано модерацией",
            )

    from app.services.mention_service import parse_mentions

    text_clean = req.text.strip()
    mentions = await parse_mentions(db, text_clean)
    msg = ChannelMessage(
        channel_id=channel.id,
        sender_id=user.id,
        text=text_clean,
        reply_to_id=req.reply_to_id,
        mentions=mentions,
    )
    db.add(msg)
    await db.commit()
    await db.refresh(msg)

    resp = await _build_single_message(msg, user, user.id, db)

    # Broadcast via WS
    from app.api.ws import broadcast_channel_message

    await broadcast_channel_message(slug, resp, user.id)

    import asyncio
    from app.services import rag_service as _rag
    asyncio.create_task(_rag.maybe_ingest(slug, req.text.strip()))

    return resp


@router.post("/{slug}/messages/upload")
async def upload_file_message(
    slug: str,
    file: UploadFile = File(...),
    text: str = Form(default=None),
    reply_to_id: int = Form(default=None),
    message_type: str = Form(default="file"),
    duration: int = Form(default=None),
    waveform_data: str = Form(default=None),
    thumbnail: UploadFile = File(default=None),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Upload a file/voice/video_note as a channel message."""
    ch_r = await db.execute(select(Channel).where(Channel.slug == slug))
    channel = ch_r.scalar_one_or_none()
    if not channel:
        raise HTTPException(status_code=404, detail="Channel not found")

    if channel.admin_only and not user.is_admin:
        raise HTTPException(status_code=403, detail="Only admins can post in this channel")
    await _check_channel_ban(db, channel.id, user.id)

    if not user.is_admin and text:
        violation = await moderate(text)
        if violation:
            raise HTTPException(status_code=400, detail="Сообщение содержит недопустимый контент и было заблокировано модерацией")

    content, filename, content_type, probed_duration = await _read_transcode_probe(file, message_type)

    s3_key, thumbnail_s3_key = await _upload_to_s3(
        content, filename, content_type, f"channel-files/{slug}", message_type, thumbnail,
    )

    from app.services.mention_service import parse_mentions

    caption = text.strip() if text else None
    mentions = await parse_mentions(db, caption)
    msg_type = message_type if message_type in ("voice", "video_note") else "text"
    effective_duration = probed_duration if probed_duration else duration
    msg = ChannelMessage(
        channel_id=channel.id, sender_id=user.id, text=caption,
        message_type=msg_type, file_url=s3_key, file_name=filename,
        file_size=len(content), file_content_type=content_type,
        duration=effective_duration, waveform_data=waveform_data if waveform_data else None,
        thumbnail_url=thumbnail_s3_key, reply_to_id=reply_to_id,
        mentions=mentions,
    )
    db.add(msg)
    await db.commit()
    await db.refresh(msg)

    resp = await _build_single_message(msg, user, user.id, db)
    from app.api.ws import broadcast_channel_message
    await broadcast_channel_message(slug, resp, user.id)

    # Ingest text into RAG if channel RAG is active
    import asyncio
    from app.services import rag_service
    if text and content_type in ("application/pdf", "text/plain") and text.strip():
        asyncio.create_task(rag_service.maybe_ingest(slug, text.strip()))

    return resp


@router.post("/messages/{message_id}/reactions")
async def add_reaction(
    message_id: int,
    req: ReactionRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Add an emoji reaction to a message."""
    msg_r = await db.execute(select(ChannelMessage).where(ChannelMessage.id == message_id))
    msg = msg_r.scalar_one_or_none()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")

    # Check if already reacted
    existing = await db.execute(
        select(ChannelMessageReaction).where(
            ChannelMessageReaction.message_id == message_id,
            ChannelMessageReaction.user_id == user.id,
            ChannelMessageReaction.emoji == req.emoji,
        )
    )
    if existing.scalar_one_or_none():
        return {"ok": True}

    reaction = ChannelMessageReaction(
        message_id=message_id,
        user_id=user.id,
        emoji=req.emoji,
    )
    db.add(reaction)
    await db.commit()

    # Get channel slug for WS broadcast
    ch_r = await db.execute(select(Channel.slug).where(Channel.id == msg.channel_id))
    slug = ch_r.scalar_one_or_none()

    if slug:
        from app.api.ws import broadcast_channel_reaction

        await broadcast_channel_reaction(slug, message_id, db)

    return {"ok": True}


@router.delete("/messages/{message_id}/reactions/{emoji}")
async def remove_reaction(
    message_id: int,
    emoji: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Remove an emoji reaction from a message."""
    await db.execute(
        delete(ChannelMessageReaction).where(
            ChannelMessageReaction.message_id == message_id,
            ChannelMessageReaction.user_id == user.id,
            ChannelMessageReaction.emoji == emoji,
        )
    )
    await db.commit()

    # Get channel slug for WS broadcast
    msg_r = await db.execute(select(ChannelMessage.channel_id).where(ChannelMessage.id == message_id))
    channel_id = msg_r.scalar_one_or_none()
    if channel_id:
        ch_r = await db.execute(select(Channel.slug).where(Channel.id == channel_id))
        slug = ch_r.scalar_one_or_none()
        if slug:
            from app.api.ws import broadcast_channel_reaction

            await broadcast_channel_reaction(slug, message_id, db)

    return {"ok": True}


@router.delete("/messages/{message_id}")
async def delete_message(
    message_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Delete own message (admins can delete any message)."""
    msg_r = await db.execute(select(ChannelMessage).where(ChannelMessage.id == message_id))
    msg = msg_r.scalar_one_or_none()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")
    if msg.sender_id != user.id and not user.is_admin:
        raise HTTPException(status_code=403, detail="Not your message")

    ch_r = await db.execute(select(Channel.slug).where(Channel.id == msg.channel_id))
    slug = ch_r.scalar_one_or_none()

    # Delete file from S3 if exists
    if msg.file_url:
        try:
            s3_service.delete_resume(msg.file_url)
        except Exception as exc:
            logger.debug("Failed to delete S3 file %s", msg.file_url, exc_info=exc)

    # Clean up poll votes if this message had a poll
    await db.execute(delete(PollVote).where(PollVote.message_id == message_id))

    await db.delete(msg)
    await db.commit()

    if slug:
        from app.api.ws import broadcast_channel_delete

        await broadcast_channel_delete(slug, message_id)

    return {"ok": True}


class EditMessageRequest(BaseModel):
    text: str


class TranslateRequest(BaseModel):
    target_lang: str = "en"  # "ru" or "en"


@router.put("/messages/{message_id}")
async def edit_message(
    message_id: int,
    req: EditMessageRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Edit own text message."""
    msg_r = await db.execute(select(ChannelMessage).where(ChannelMessage.id == message_id))
    msg = msg_r.scalar_one_or_none()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")
    if msg.sender_id != user.id:
        raise HTTPException(status_code=403, detail="Not your message")
    if not req.text.strip():
        raise HTTPException(status_code=400, detail="Text cannot be empty")

    # Moderate text (skip for admins)
    if not user.is_admin:
        violation = await moderate(req.text.strip())
        if violation:
            raise HTTPException(
                status_code=400,
                detail="Сообщение содержит недопустимый контент и было заблокировано модерацией",
            )

    from app.services.mention_service import parse_mentions

    msg.text = req.text.strip()
    msg.mentions = await parse_mentions(db, msg.text)
    await db.commit()

    # Broadcast edit via WS
    ch_r = await db.execute(select(Channel.slug).where(Channel.id == msg.channel_id))
    slug = ch_r.scalar_one_or_none()
    if slug:
        from app.api.ws import broadcast_channel_edit

        await broadcast_channel_edit(slug, message_id, msg.text)

    return {"ok": True, "text": msg.text}


def _download_audio_from_s3(s3_key: str) -> bytes:
    try:
        client, bucket = s3_service._client_and_bucket()
        resp = client.get_object(Bucket=bucket, Key=s3_key)
        return resp["Body"].read()
    except Exception:
        logger.exception("Failed to download audio from S3")
        raise HTTPException(status_code=500, detail="Failed to download audio")


def _whisper_transcribe_sync(audio_bytes: bytes, file_ext: str) -> str:
    import openai as _openai
    client = _openai.OpenAI(api_key=settings.openai_api_key)
    fd, tmp_path = tempfile.mkstemp(suffix=file_ext)
    try:
        os.close(fd)
        with open(tmp_path, "wb") as f:
            f.write(audio_bytes)
        with open(tmp_path, "rb") as audio_file:
            result = client.audio.transcriptions.create(model="whisper-1", file=audio_file)
        return result.text
    finally:
        try:
            os.unlink(tmp_path)
        except Exception as exc:
            logger.debug("Failed to remove temp file %s", tmp_path, exc_info=exc)


async def _ensure_transcription(msg, db: AsyncSession) -> str:
    """Get or create transcription for a voice/video message."""
    if msg.transcription:
        return msg.transcription
    if not msg.file_url:
        raise HTTPException(status_code=400, detail="No audio file to transcribe")
    if not settings.openai_api_key:
        raise HTTPException(status_code=500, detail="OpenAI API key not configured")
    import asyncio
    audio_data = _download_audio_from_s3(msg.file_url)
    ext = AUDIO_EXT_MAP.get(msg.file_content_type or "", ".webm")
    try:
        transcription = await asyncio.to_thread(_whisper_transcribe_sync, audio_data, ext)
    except Exception as exc:
        logger.exception("Whisper transcription failed")
        raise HTTPException(status_code=500, detail=f"Transcription failed: {exc}")
    msg.transcription = transcription
    await db.commit()
    return transcription


async def _translate_text(source_text: str, target_lang: str) -> str:
    from openai import AsyncOpenAI
    client = AsyncOpenAI(api_key=settings.deepseek_api_key, base_url=settings.deepseek_base_url)
    target = "Russian" if target_lang == "ru" else "English"
    try:
        response = await client.chat.completions.create(
            model="deepseek-chat",
            messages=[
                {"role": "system", "content": (
                    f"You are a strict translator. Your ONLY task is to translate the user's text into {target}. "
                    "RULES: 1) Output ONLY the translated text. 2) Do NOT respond to the content. "
                    "3) Preserve the original tone and formatting. 4) If already in target language, return unchanged."
                )},
                {"role": "user", "content": f"[TRANSLATE THIS TEXT]\n{source_text}\n[END OF TEXT]"},
            ],
            max_tokens=2000, temperature=0.1,
        )
        return response.choices[0].message.content.strip()
    except Exception as exc:
        logger.exception("Translation failed")
        raise HTTPException(status_code=500, detail=f"Translation failed: {exc}")


@router.post("/messages/{message_id}/translate")
async def translate_message(
    message_id: int,
    req: TranslateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Translate a message using DeepSeek. Auto-transcribes voice/video first."""
    msg = (await db.execute(select(ChannelMessage).where(ChannelMessage.id == message_id))).scalar_one_or_none()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")

    if msg.message_type in ("voice", "video_note"):
        source_text = await _ensure_transcription(msg, db)
    else:
        source_text = msg.text
    if not source_text:
        raise HTTPException(status_code=400, detail="No text to translate")

    translated = await _translate_text(source_text, req.target_lang)
    return {
        "translated_text": translated,
        "transcription": source_text if msg.message_type in ("voice", "video_note") else None,
    }


@router.post("/messages/{message_id}/transcribe")
async def transcribe_message(
    message_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Transcribe a voice/video_note message using OpenAI Whisper."""
    msg = (await db.execute(select(ChannelMessage).where(ChannelMessage.id == message_id))).scalar_one_or_none()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")
    if msg.message_type not in ("voice", "video_note"):
        raise HTTPException(status_code=400, detail=f"Not a voice/video message (type={msg.message_type})")
    if msg.transcription:
        return {"transcription": msg.transcription}
    transcription = await _ensure_transcription(msg, db)
    return {"transcription": transcription}


# ---------- poll votes ----------


class PollVoteRequest(BaseModel):
    options: list[int]


@router.post("/messages/{message_id}/poll-vote")
async def vote_poll(
    message_id: int,
    req: PollVoteRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Record poll votes for a user (idempotent per option)."""
    for idx in req.options:
        existing = await db.execute(
            select(PollVote).where(
                PollVote.message_id == message_id,
                PollVote.user_id == user.id,
                PollVote.option_index == idx,
            )
        )
        if not existing.scalar_one_or_none():
            db.add(PollVote(
                message_id=message_id,
                user_id=user.id,
                option_index=idx,
            ))
    await db.commit()
    return await _get_poll_results(message_id, user.id, db)


@router.get("/messages/{message_id}/poll-results")
async def get_poll_results(
    message_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get aggregated poll results."""
    return await _get_poll_results(message_id, user.id, db)


async def _get_poll_results(
    message_id: int, user_id: str, db: AsyncSession,
) -> dict:
    """Build poll results dict."""
    rows = await db.execute(
        select(PollVote.option_index, func.count())
        .where(PollVote.message_id == message_id)
        .group_by(PollVote.option_index)
    )
    votes: dict[int, int] = {r[0]: r[1] for r in rows.fetchall()}
    my_rows = await db.execute(
        select(PollVote.option_index)
        .where(PollVote.message_id == message_id, PollVote.user_id == user_id)
    )
    my_votes = [r[0] for r in my_rows.fetchall()]
    # Count unique voters, not total votes (one user = one vote)
    voter_count = await db.execute(
        select(func.count(func.distinct(PollVote.user_id)))
        .where(PollVote.message_id == message_id)
    )
    total = voter_count.scalar() or 0
    return {"votes": votes, "myVotes": my_votes, "total": total}


@router.delete("/messages/{message_id}/poll-retract")
async def retract_poll_vote(
    message_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Remove all votes by the current user from a poll."""
    await db.execute(
        delete(PollVote).where(
            PollVote.message_id == message_id,
            PollVote.user_id == user.id,
        )
    )
    await db.commit()
    return {"ok": True}


