"""REST API for direct (private) messages between users."""

import asyncio
import json
import logging
import os
import subprocess
import tempfile
import uuid
from urllib.parse import quote

from fastapi import APIRouter, Depends, HTTPException, Request, UploadFile, File, Form, Query
from pydantic import BaseModel, Field
from sqlalchemy import select, or_, and_, func, update, delete
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.utils.sql import escape_like
from app.models.user import User
from app.models.direct_message import (
    DirectConversation,
    DirectMessage,
    DirectMessageReaction,
    DirectConversationMute,
    UserBlock,
)
from app.api.dm_relations import ensure_can_dm, should_push_dm, fetch_block_sets
from app.models.channel import PollVote
from app.services.auth_service import get_current_user
from app.services import s3_service
from app.services.push_service import notify_user_push
from app.config import settings
from app.utils.rate_limit import limiter

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/dm", tags=["direct-messages"])


class SendMessageRequest(BaseModel):
    text: str = Field(min_length=1, max_length=10000)
    reply_to_id: int | None = None


class SearchUsersRequest(BaseModel):
    query: str


class ReactionRequest(BaseModel):
    emoji: str


class TranslateRequest(BaseModel):
    target_lang: str = "en"


# ---------- helpers ----------


def _get_conversation_filter(user_id: str, other_id: str):
    """Return filter for finding conversation between two users (order-independent)."""
    return or_(
        and_(DirectConversation.user1_id == user_id, DirectConversation.user2_id == other_id),
        and_(DirectConversation.user1_id == other_id, DirectConversation.user2_id == user_id),
    )


async def _get_or_create_conversation(db: AsyncSession, user_id: str, other_id: str) -> DirectConversation:
    """Get existing or create new conversation between two users."""
    r = await db.execute(select(DirectConversation).where(_get_conversation_filter(user_id, other_id)))
    conv = r.scalar_one_or_none()
    if conv:
        # Clear deleted_for when a new message is sent
        if conv.deleted_for:
            conv.deleted_for = []
        return conv
    conv = DirectConversation(user1_id=user_id, user2_id=other_id)
    db.add(conv)
    await db.commit()
    await db.refresh(conv)
    return conv


def _msg_to_dict(
    msg: DirectMessage, sender: User | None, reactions_map: dict, current_user_id: str,
) -> dict:
    """Build message response dict without DB calls."""
    file_url = None
    if msg.file_url:
        try:
            file_url = s3_service.generate_public_url(msg.file_url)
        except Exception:
            logger.debug("Public URL failed for file_url=%s", msg.file_url)

    thumb_url = None
    if msg.thumbnail_url:
        try:
            thumb_url = s3_service.generate_public_url(msg.thumbnail_url)
        except Exception:
            logger.debug("Public URL failed for thumbnail=%s", msg.thumbnail_url)

    waveform = None
    if msg.waveform_data:
        try:
            waveform = json.loads(msg.waveform_data)
        except Exception:
            logger.debug("Waveform parse failed for msg id=%s", msg.id)

    return {
        "id": msg.id,
        "conversation_id": msg.conversation_id,
        "sender_id": msg.sender_id,
        "sender_name": sender.name if sender else "Удалён",
        "sender_avatar": sender.avatar_url if sender else None,
        "text": msg.text,
        "message_type": msg.message_type or "text",
        "file_url": file_url,
        "file_name": msg.file_name,
        "file_size": msg.file_size,
        "file_content_type": msg.file_content_type,
        "duration": msg.duration,
        "waveform_data": waveform,
        "thumbnail_url": thumb_url,
        "is_read": msg.is_read,
        "is_mine": msg.sender_id == current_user_id,
        "reply_to_id": msg.reply_to_id,
        "transcription": msg.transcription,
        "reactions": reactions_map.get(msg.id, []),
        "created_at": msg.created_at.isoformat() if msg.created_at else None,
    }


async def _load_dm_reactions(
    db: AsyncSession, msg_ids: list[int], current_user_id: str,
) -> dict[int, list[dict]]:
    """Batch-load reactions for a list of message IDs (2 queries total)."""
    if not msg_ids:
        return {}
    # Aggregate counts
    r = await db.execute(
        select(
            DirectMessageReaction.message_id,
            DirectMessageReaction.emoji,
            func.count().label("cnt"),
        )
        .where(DirectMessageReaction.message_id.in_(msg_ids))
        .group_by(DirectMessageReaction.message_id, DirectMessageReaction.emoji)
    )
    counts: dict[int, list[tuple[str, int]]] = {}
    for mid, emoji, cnt in r.fetchall():
        counts.setdefault(mid, []).append((emoji, cnt))

    # Current user's reactions
    ur = await db.execute(
        select(DirectMessageReaction.message_id, DirectMessageReaction.emoji)
        .where(
            DirectMessageReaction.message_id.in_(msg_ids),
            DirectMessageReaction.user_id == current_user_id,
        )
    )
    user_reacted: set[tuple[int, str]] = {(mid, em) for mid, em in ur.fetchall()}

    result: dict[int, list[dict]] = {}
    for mid, emoji_list in counts.items():
        result[mid] = [
            {"emoji": em, "count": cnt, "reacted": (mid, em) in user_reacted}
            for em, cnt in emoji_list
        ]
    return result


async def _build_dm_messages_batch(
    messages: list[DirectMessage],
    senders: dict[str, User],
    current_user_id: str,
    db: AsyncSession,
) -> list[dict]:
    """Build message responses for a batch — 2 queries for reactions instead of N*M."""
    if not messages:
        return []
    msg_ids = [m.id for m in messages]
    reactions_map = await _load_dm_reactions(db, msg_ids, current_user_id)
    return [
        _msg_to_dict(msg, senders.get(msg.sender_id), reactions_map, current_user_id)
        for msg in messages
    ]


def _new_dm_message_dict(msg: DirectMessage, sender: User, current_user_id: str) -> dict:
    """Build a response for a just-created message — no DB calls.

    A brand-new message has no reactions yet, so the two reaction lookups are
    skipped entirely. Each skipped query is a full round trip to the managed
    database, so dropping them noticeably cuts send latency.
    """
    return _msg_to_dict(msg, sender, {}, current_user_id)


async def _broadcast_new_dm(sender: User, target: User, resp: dict) -> None:
    """Push a new_dm to both parties. peer_* is the other side per recipient,
    so each client can build a correct conversation row before it knows them."""
    from app.api.ws import manager

    receiver_resp = {**resp, "is_mine": False}
    await manager.send_to_user(target.id, {
        "type": "new_dm", "conversation_user_id": sender.id,
        "peer_name": sender.name, "peer_avatar": sender.avatar_url, "message": receiver_resp,
    })
    await manager.send_to_user(sender.id, {
        "type": "new_dm", "conversation_user_id": target.id,
        "peer_name": target.name, "peer_avatar": target.avatar_url, "message": resp,
    })


async def _load_msg_for_participant(
    db: AsyncSession, message_id: int, user_id: str,
) -> tuple[DirectMessage, DirectConversation]:
    """Load DM + conversation and ensure user is a participant. Raises 404/403."""
    msg = (
        await db.execute(select(DirectMessage).where(DirectMessage.id == message_id))
    ).scalar_one_or_none()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")
    conv = (
        await db.execute(
            select(DirectConversation).where(DirectConversation.id == msg.conversation_id)
        )
    ).scalar_one_or_none()
    if not conv or user_id not in (conv.user1_id, conv.user2_id):
        raise HTTPException(status_code=404, detail="Message not found")
    return msg, conv


# ---------- Endpoints ----------


async def _fetch_conv_unread(
    db: AsyncSession, conv_ids: list[int], user_id: str,
) -> dict[int, int]:
    r = await db.execute(
        select(DirectMessage.conversation_id, func.count(DirectMessage.id))
        .where(
            DirectMessage.conversation_id.in_(conv_ids),
            DirectMessage.sender_id != user_id,
            DirectMessage.is_read == False,
        )
        .group_by(DirectMessage.conversation_id)
    )
    return dict(r.fetchall())


@router.get("/conversations")
async def list_conversations(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """List all conversations for the current user (batched queries)."""
    from sqlalchemy import text as sa_text
    r = await db.execute(
        select(DirectConversation)
        .where(
            or_(DirectConversation.user1_id == user.id, DirectConversation.user2_id == user.id),
            sa_text("NOT (:uid = ANY(deleted_for))").bindparams(uid=user.id),
        )
        .order_by(DirectConversation.last_message_at.desc().nullslast())
    )
    active_convs = r.scalars().all()
    if not active_convs:
        return []

    other_ids = {(c.user2_id if c.user1_id == user.id else c.user1_id) for c in active_convs}
    users_r = await db.execute(select(User).where(User.id.in_(list(other_ids))))
    users_map = {u.id: u for u in users_r.scalars().all()}

    unread_map = await _fetch_conv_unread(db, [c.id for c in active_convs], user.id)

    muted_r = await db.execute(
        select(DirectConversationMute.other_user_id).where(
            DirectConversationMute.user_id == user.id,
            DirectConversationMute.other_user_id.in_(list(other_ids)),
        )
    )
    muted_set = {row[0] for row in muted_r.fetchall()}

    i_blocked, blocked_me = await fetch_block_sets(db, user.id, list(other_ids))

    result = []
    for conv in active_convs:
        oid = conv.user2_id if conv.user1_id == user.id else conv.user1_id
        other = users_map.get(oid)
        if not other:
            continue
        is_muted = oid in muted_set
        result.append({
            "id": conv.id,
            "user_id": other.id,
            "user_name": other.name,
            "user_avatar": other.avatar_url,
            "user_job_title": other.job_title,
            "last_message": conv.last_message_text,
            "last_message_at": conv.last_message_at.isoformat() if conv.last_message_at else None,
            "unread_count": 0 if is_muted else unread_map.get(conv.id, 0),
            "is_muted": is_muted,
            "is_blocked_by_me": oid in i_blocked,
            "is_blocked_by_them": oid in blocked_me,
        })

    return result


class DeleteConversationRequest(BaseModel):
    for_all: bool = False


@router.post("/conversations/{conversation_id}/delete")
async def delete_conversation(
    conversation_id: int,
    req: DeleteConversationRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Delete a conversation: only for me, or for both users."""
    conv_r = await db.execute(select(DirectConversation).where(DirectConversation.id == conversation_id))
    conv = conv_r.scalar_one_or_none()
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found")
    if user.id not in (conv.user1_id, conv.user2_id):
        raise HTTPException(status_code=403, detail="Forbidden")

    other_id = conv.user2_id if conv.user1_id == user.id else conv.user1_id
    from app.api.ws import manager

    if req.for_all:
        # Full delete for both
        await db.execute(delete(DirectMessage).where(DirectMessage.conversation_id == conversation_id))
        await db.execute(delete(DirectConversation).where(DirectConversation.id == conversation_id))
        await db.commit()
        await manager.send_to_user(
            other_id,
            {
                "type": "dm_conversation_deleted",
                "conversation_id": conversation_id,
                "deleted_by": user.id,
            },
        )
    else:
        # Soft delete: add user to deleted_for array
        current = list(conv.deleted_for or [])
        if user.id not in current:
            current.append(user.id)
        if set(current) >= {conv.user1_id, conv.user2_id}:
            # Both deleted — remove fully
            await db.execute(delete(DirectMessage).where(DirectMessage.conversation_id == conversation_id))
            await db.execute(delete(DirectConversation).where(DirectConversation.id == conversation_id))
        else:
            conv.deleted_for = current
        await db.commit()

    return {"ok": True}


@router.get("/search-users")
async def search_users(
    q: str = Query(..., min_length=1),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Search users by name to start a conversation."""
    r = await db.execute(select(User).where(User.id != user.id, User.name.ilike(f"%{escape_like(q)}%")).limit(20))
    users = r.scalars().all()
    if not users:
        return []
    found_ids = [u.id for u in users]
    block_r = await db.execute(
        select(UserBlock.blocker_id, UserBlock.blocked_id).where(
            or_(
                and_(UserBlock.blocker_id == user.id, UserBlock.blocked_id.in_(found_ids)),
                and_(UserBlock.blocked_id == user.id, UserBlock.blocker_id.in_(found_ids)),
            )
        )
    )
    blocked_ids = {b if b != user.id else a for a, b in block_r.fetchall()}
    return [
        {
            "id": u.id,
            "name": u.name,
            "avatar_url": u.avatar_url,
            "job_title": u.job_title,
        }
        for u in users if u.id not in blocked_ids
    ]


@router.get("/messages/{user_id}")
async def get_messages(
    user_id: str,
    before_id: int | None = None,
    around_id: int | None = None,
    limit: int = 50,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Get messages in conversation with a specific user."""
    r = await db.execute(select(DirectConversation).where(_get_conversation_filter(user.id, user_id)))
    conv = r.scalar_one_or_none()
    if not conv:
        return []

    if around_id:
        half = limit // 2
        q_before = (
            select(DirectMessage)
            .where(DirectMessage.conversation_id == conv.id, DirectMessage.id <= around_id)
            .order_by(DirectMessage.id.desc())
            .limit(half + 1)
        )
        q_after = (
            select(DirectMessage)
            .where(DirectMessage.conversation_id == conv.id, DirectMessage.id > around_id)
            .order_by(DirectMessage.id.asc())
            .limit(half)
        )
        before_r = await db.execute(q_before)
        after_r = await db.execute(q_after)
        messages = list(reversed(before_r.scalars().all())) + list(after_r.scalars().all())
    else:
        q = select(DirectMessage).where(DirectMessage.conversation_id == conv.id)
        if before_id:
            q = q.where(DirectMessage.id < before_id)
        q = q.order_by(DirectMessage.id.desc()).limit(limit)

        msg_r = await db.execute(q)
        messages = list(reversed(msg_r.scalars().all()))

    # Get senders
    sender_ids = list(set(m.sender_id for m in messages))
    senders = {}
    if sender_ids:
        sr = await db.execute(select(User).where(User.id.in_(sender_ids)))
        senders = {u.id: u for u in sr.scalars()}

    # Get reply previews
    reply_ids = [m.reply_to_id for m in messages if m.reply_to_id]
    reply_map = {}
    if reply_ids:
        rr = await db.execute(select(DirectMessage.id, DirectMessage.text).where(DirectMessage.id.in_(reply_ids)))
        for rid, rtxt in rr.fetchall():
            if rtxt:
                reply_map[rid] = rtxt[:100]

    result = await _build_dm_messages_batch(messages, senders, user.id, db)
    for resp, msg in zip(result, messages):
        resp["reply_preview"] = reply_map.get(msg.reply_to_id) if msg.reply_to_id else None

    # Mark-read is client-driven (POST /dm/messages/{user_id}/read) — fired only
    # after the user actually scrolls to the bottom of the list.
    return result


@router.post("/messages/{user_id}")
async def send_message(
    user_id: str,
    req: SendMessageRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Send a text message to a user."""
    if user_id == user.id:
        raise HTTPException(status_code=400, detail="Cannot message yourself")

    # Verify target user exists
    target_r = await db.execute(select(User).where(User.id == user_id))
    target = target_r.scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="User not found")

    await ensure_can_dm(db, user.id, user_id)

    conv = await _get_or_create_conversation(db, user.id, user_id)

    msg = DirectMessage(
        conversation_id=conv.id,
        sender_id=user.id,
        text=req.text.strip(),
        reply_to_id=req.reply_to_id,
    )
    db.add(msg)

    # Update conversation last message
    conv.last_message_text = req.text.strip()[:100]
    conv.last_message_at = func.now()

    await db.commit()

    resp = _new_dm_message_dict(msg, user, user.id)
    resp["reply_preview"] = None
    if req.reply_to_id:
        rr = await db.execute(select(DirectMessage.text).where(DirectMessage.id == req.reply_to_id))
        rtxt = rr.scalar()
        if rtxt:
            resp["reply_preview"] = rtxt[:100]

    await _broadcast_new_dm(user, target, resp)
    _push_dm(user_id, user, req.text.strip())

    return resp


def _transcode_to_mp4(input_bytes: bytes, is_audio_only: bool):
    """Transcode webm to mp4/m4a for Safari compatibility."""
    try:
        fd, inp_path = tempfile.mkstemp(suffix=".webm")
        os.close(fd)
        with open(inp_path, "wb") as f:
            f.write(input_bytes)

        if is_audio_only:
            out_path = inp_path.replace(".webm", ".m4a")
            cmd = ["ffmpeg", "-y", "-i", inp_path, "-c:a", "aac", "-b:a", "128k", "-movflags", "+faststart", out_path]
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
            return None
        with open(out_path, "rb") as f:
            data = f.read()
        return data, ct
    except Exception:
        return None
    finally:
        for p in [inp_path, out_path]:
            try:
                os.unlink(p)
            except Exception as exc:
                logger.debug("Failed to remove temp file %s", p, exc_info=exc)


def _probe_duration_seconds_dm(input_bytes: bytes, suffix: str = ".webm") -> int | None:
    """ffprobe-based real duration (seconds). Avoids trusting client setInterval timer."""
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
        logger.debug("ffprobe failed (dm): %s", exc)
        return None
    finally:
        if path:
            try:
                os.unlink(path)
            except Exception as exc:
                logger.debug("Failed to remove temp file %s", path, exc_info=exc)


async def _read_and_transcode_dm(
    file: UploadFile, message_type: str,
) -> tuple[bytes, str, str, int | None]:
    content = await file.read()
    if len(content) > 20 * 1024 * 1024:
        raise HTTPException(status_code=400, detail="File too large (max 20MB)")
    filename = file.filename or "file"
    content_type = file.content_type or "application/octet-stream"
    probed: int | None = None
    if message_type in ("voice", "video_note"):
        probed = _probe_duration_seconds_dm(
            content, ".webm" if "webm" in content_type else ".mp4",
        )
    if message_type in ("voice", "video_note") and "webm" in content_type:
        is_audio = message_type == "voice"
        transcoded = _transcode_to_mp4(content, is_audio)
        if transcoded:
            content, content_type = transcoded
            filename = os.path.splitext(filename)[0] + (".m4a" if is_audio else ".mp4")
    return content, filename, content_type, probed


async def _upload_dm_to_s3(content: bytes, filename: str, content_type: str, conv_id, message_type: str, thumbnail) -> tuple[str, str | None]:
    unique_id = uuid.uuid4().hex[:8]
    safe_name = quote(filename, safe=".-_")
    s3_key = f"dm-files/{conv_id}/{unique_id}_{safe_name}"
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
            thumbnail_s3_key = f"dm-files/{conv_id}/{unique_id}_thumb.jpg"
            client, bucket = s3_service._client_and_bucket()
            client.put_object(Bucket=bucket, Key=thumbnail_s3_key, Body=thumb_content, ContentType="image/jpeg", ACL="public-read")
        except Exception:
            logger.warning("Failed to upload video thumbnail")
    return s3_key, thumbnail_s3_key


def _dm_last_text(text: str | None, msg_type: str) -> str:
    if text:
        return text.strip()[:100]
    if msg_type == "voice":
        return "[аудио]"
    if msg_type == "video_note":
        return "[видео]"
    return "[файл]"


def _push_dm(receiver_id: str, sender: User, body: str) -> None:
    """Fire a background web-push for an incoming DM (non-blocking).

    The service worker shows it only when no app window is focused, so an
    active user hears the in-app sound instead of getting a duplicate banner.
    """
    async def _runner() -> None:
        if not await should_push_dm(receiver_id, sender.id):
            return
        await notify_user_push(
            receiver_id,
            title=sender.name or "Новое сообщение",
            body=body[:150] or "Новое сообщение",
            url=f"/messages/{sender.id}",
        )

    asyncio.create_task(_runner())


@router.post("/messages/{user_id}/upload")
async def upload_dm_file(
    user_id: str,
    file: UploadFile = File(...),
    text: str | None = Form(None),
    message_type: str = Form("text"),
    duration: int | None = Form(None),
    waveform_data: str | None = Form(None),
    thumbnail: UploadFile | None = File(None),
    reply_to_id: int | None = Form(None),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Upload a file/voice/video_note as a DM."""
    if user_id == user.id:
        raise HTTPException(status_code=400, detail="Cannot message yourself")
    target = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="User not found")

    await ensure_can_dm(db, user.id, user_id)

    conv = await _get_or_create_conversation(db, user.id, user_id)
    content, filename, content_type, probed_duration = await _read_and_transcode_dm(file, message_type)
    s3_key, thumbnail_s3_key = await _upload_dm_to_s3(content, filename, content_type, conv.id, message_type, thumbnail)

    msg_type = message_type if message_type in ("voice", "video_note") else "text"
    effective_duration = probed_duration if probed_duration else duration
    msg = DirectMessage(
        conversation_id=conv.id, sender_id=user.id, text=text.strip() if text else None,
        message_type=msg_type, file_url=s3_key, file_name=filename, file_size=len(content),
        file_content_type=content_type, duration=effective_duration,
        waveform_data=waveform_data if waveform_data else None,
        thumbnail_url=thumbnail_s3_key, reply_to_id=reply_to_id,
    )
    db.add(msg)
    conv.last_message_text = _dm_last_text(text, msg_type)
    conv.last_message_at = func.now()
    await db.commit()

    resp = _new_dm_message_dict(msg, user, user.id)
    resp["reply_preview"] = None

    await _broadcast_new_dm(user, target, resp)
    _push_dm(user_id, user, _dm_last_text(text, msg_type))
    return resp


@router.delete("/messages/{message_id}")
async def delete_dm_message(
    message_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Delete a DM message (only sender can delete)."""
    msg_r = await db.execute(select(DirectMessage).where(DirectMessage.id == message_id))
    msg = msg_r.scalar_one_or_none()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found")
    if msg.sender_id != user.id:
        raise HTTPException(status_code=403, detail="Can only delete own messages")

    # Get conversation to find other user
    conv_r = await db.execute(select(DirectConversation).where(DirectConversation.id == msg.conversation_id))
    conv = conv_r.scalar_one_or_none()
    other_id = conv.user2_id if conv.user1_id == user.id else conv.user1_id

    # Clean up poll votes if this message had a poll
    await db.execute(delete(PollVote).where(PollVote.message_id == message_id))

    await db.delete(msg)
    await db.commit()

    from app.api.ws import manager

    data = {"type": "dm_deleted", "message_id": message_id, "conversation_user_id": other_id}
    await manager.send_to_user(user.id, data)
    data["conversation_user_id"] = user.id
    await manager.send_to_user(other_id, data)

    return {"ok": True}


@router.post("/messages/{user_id}/read")
async def mark_read(
    user_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Mark all messages from user_id as read."""
    r = await db.execute(select(DirectConversation).where(_get_conversation_filter(user.id, user_id)))
    conv = r.scalar_one_or_none()
    if not conv:
        return {"ok": True}

    await db.execute(
        update(DirectMessage)
        .where(
            DirectMessage.conversation_id == conv.id,
            DirectMessage.sender_id != user.id,
            DirectMessage.is_read == False,
        )
        .values(is_read=True)
    )
    await db.commit()
    return {"ok": True}


# ---------- Reactions ----------


@router.post("/messages/{message_id}/reactions")
async def add_dm_reaction(
    message_id: int,
    req: ReactionRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Add an emoji reaction to a DM."""
    msg, _ = await _load_msg_for_participant(db, message_id, user.id)

    existing = await db.execute(
        select(DirectMessageReaction).where(
            DirectMessageReaction.message_id == message_id,
            DirectMessageReaction.user_id == user.id,
            DirectMessageReaction.emoji == req.emoji,
        )
    )
    if existing.scalar_one_or_none():
        return {"ok": True}

    # Save before commit to avoid stale references after session expire
    conversation_id = msg.conversation_id
    mid = msg.id

    reaction = DirectMessageReaction(message_id=message_id, user_id=user.id, emoji=req.emoji)
    db.add(reaction)
    await db.commit()

    # Broadcast reaction update
    conv_r = await db.execute(select(DirectConversation).where(DirectConversation.id == conversation_id))
    conv = conv_r.scalar_one_or_none()
    if conv:
        other_id = conv.user2_id if conv.user1_id == user.id else conv.user1_id
        await _broadcast_dm_reaction(mid, user.id, other_id, db)

    return {"ok": True}


@router.delete("/messages/{message_id}/reactions/{emoji}")
async def remove_dm_reaction(
    message_id: int,
    emoji: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Remove an emoji reaction from a DM."""
    msg, _ = await _load_msg_for_participant(db, message_id, user.id)

    # Save before commit to avoid stale references after session expire
    conversation_id = msg.conversation_id
    mid = msg.id

    await db.execute(
        delete(DirectMessageReaction).where(
            DirectMessageReaction.message_id == message_id,
            DirectMessageReaction.user_id == user.id,
            DirectMessageReaction.emoji == emoji,
        )
    )
    await db.commit()

    conv_r = await db.execute(select(DirectConversation).where(DirectConversation.id == conversation_id))
    conv = conv_r.scalar_one_or_none()
    if conv:
        other_id = conv.user2_id if conv.user1_id == user.id else conv.user1_id
        await _broadcast_dm_reaction(mid, user.id, other_id, db)

    return {"ok": True}


async def _broadcast_dm_reaction(message_id: int, user_id: str, other_id: str, db: AsyncSession):
    """Broadcast updated reactions for a DM."""
    r = await db.execute(
        select(DirectMessageReaction.emoji, func.count().label("cnt"))
        .where(DirectMessageReaction.message_id == message_id)
        .group_by(DirectMessageReaction.emoji)
    )
    emoji_counts = r.fetchall()

    # Build per-user reaction lists with 'reacted' flag
    from app.api.ws import manager

    for uid in (user_id, other_id):
        reaction_list = []
        for emoji, cnt in emoji_counts:
            ur = await db.execute(
                select(DirectMessageReaction.id).where(
                    DirectMessageReaction.message_id == message_id,
                    DirectMessageReaction.user_id == uid,
                    DirectMessageReaction.emoji == emoji,
                )
            )
            reaction_list.append({"emoji": emoji, "count": cnt, "reacted": ur.scalar_one_or_none() is not None})
        await manager.send_to_user(uid, {"type": "dm_reaction", "message_id": message_id, "reactions": reaction_list})


# ---------- Transcribe ----------


@router.post("/messages/{message_id}/transcribe")
@limiter.limit("10/minute")
async def transcribe_dm_message(
    request: Request,
    message_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Transcribe voice/video_note DM using Whisper."""
    msg, _ = await _load_msg_for_participant(db, message_id, user.id)

    if msg.message_type not in ("voice", "video_note"):
        raise HTTPException(status_code=400, detail="Not a voice/video message")

    if msg.transcription:
        return {"transcription": msg.transcription}

    if not msg.file_url:
        raise HTTPException(status_code=400, detail="No file")
    if not settings.openai_api_key:
        raise HTTPException(status_code=500, detail="OpenAI API key not configured")

    try:
        s3_client, bucket = s3_service._client_and_bucket()
        resp = s3_client.get_object(Bucket=bucket, Key=msg.file_url)
        audio_data = resp["Body"].read()
    except Exception:
        logger.exception("Failed to download audio from S3")
        raise HTTPException(status_code=500, detail="Failed to download audio")

    ext_map = {
        "audio/webm": ".webm",
        "audio/webm;codecs=opus": ".webm",
        "audio/mp4": ".m4a",
        "audio/ogg": ".ogg",
        "video/webm": ".webm",
        "video/mp4": ".mp4",
    }
    ext = ext_map.get(msg.file_content_type or "", ".webm")

    import openai as _openai
    import asyncio

    def _do_transcribe(audio_bytes: bytes, file_ext: str) -> str:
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

    try:
        transcription = await asyncio.to_thread(_do_transcribe, audio_data, ext)
    except Exception:
        logger.exception("Whisper transcription failed")
        raise HTTPException(status_code=500, detail="Transcription failed")

    msg.transcription = transcription
    await db.commit()
    return {"transcription": transcription}


# ---------- Translate ----------


@router.post("/messages/{message_id}/translate")
@limiter.limit("15/minute")
async def translate_dm_message(
    request: Request,
    message_id: int,
    req: TranslateRequest,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Translate a DM message using DeepSeek."""
    from app.api.channels import _ensure_transcription, _translate_text

    msg, _ = await _load_msg_for_participant(db, message_id, user.id)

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
