"""WebSocket endpoint for real-time chat messages and invitation status updates.

Uses Redis pub/sub so that WS events reach users regardless of which uvicorn
worker holds their connection.
"""

import asyncio
import json
import logging
from typing import Dict, Set

from fastapi import APIRouter, WebSocket, WebSocketDisconnect
from sqlalchemy import select, func

from app.database import async_session
from app.models.user import User
from app.models.interview_invitation import InterviewInvitation, Message
from app.services.auth_service import decode_token
from app.config import settings

logger = logging.getLogger(__name__)

router = APIRouter()


# ---------- Redis pub/sub layer ----------

_redis_pub = None  # publishing client (shared)
_redis_sub = None  # subscriber client
_sub_task = None  # background asyncio task


async def _init_redis_pubsub():
    """Create Redis pub/sub clients and start listener."""
    global _redis_pub, _redis_sub, _sub_task
    try:
        import redis.asyncio as aioredis

        from app.services.cache_service import redis_connect_kwargs

        kw = redis_connect_kwargs(settings.redis_url)
        _redis_pub = aioredis.from_url(settings.redis_url, **kw)
        await asyncio.wait_for(_redis_pub.ping(), timeout=12)

        _redis_sub = aioredis.from_url(settings.redis_url, **kw)
        pubsub = _redis_sub.pubsub()
        await pubsub.subscribe("ws:broadcast")
        _sub_task = asyncio.create_task(_redis_listener(pubsub))
        logger.info("Redis pub/sub initialized for WS")
    except Exception as e:
        logger.warning("Redis pub/sub unavailable (%s), falling back to local-only WS", e)
        _redis_pub = None
        _redis_sub = None


async def _redis_listener(pubsub):
    """Background task: read messages from Redis and deliver to local WS connections."""
    logger.info("Redis WS listener started")
    try:
        while True:
            raw = await pubsub.get_message(ignore_subscribe_messages=True, timeout=1.0)
            if raw is None:
                await asyncio.sleep(0.01)
                continue
            try:
                envelope = json.loads(raw["data"])
                target = envelope.get("target")  # "user:<id>" or "all"
                payload = envelope.get("payload")
                exclude = envelope.get("exclude")
                if not payload:
                    continue

                if target and target.startswith("user:"):
                    user_id = target[5:]
                    await manager._local_send_to_user(user_id, payload)
                elif target == "all":
                    await manager._local_broadcast_all(payload, exclude_user_id=exclude)
            except Exception:
                logger.exception("Error processing Redis WS message")
    except asyncio.CancelledError:
        pass
    except Exception:
        logger.exception("Redis listener died")


async def _publish(envelope: dict):
    """Publish envelope to Redis; fall back to local delivery."""
    if _redis_pub:
        try:
            await _redis_pub.publish("ws:broadcast", json.dumps(envelope, ensure_ascii=False))
            return
        except Exception:
            logger.warning("Redis publish failed, delivering locally")
    # Fallback: deliver locally
    target = envelope.get("target")
    payload = envelope.get("payload")
    exclude = envelope.get("exclude")
    if target and target.startswith("user:"):
        await manager._local_send_to_user(target[5:], payload)
    elif target == "all":
        await manager._local_broadcast_all(payload, exclude_user_id=exclude)


# ---------- Connection Manager ----------


class ConnectionManager:
    """Manages active WebSocket connections per user on THIS worker."""

    def __init__(self):
        self.connections: Dict[str, Set[WebSocket]] = {}

    async def connect(self, user_id: str, ws: WebSocket):
        await ws.accept()
        self.connect_ws(user_id, ws)

    def connect_ws(self, user_id: str, ws: WebSocket):
        """Register an already-accepted WebSocket."""
        if user_id not in self.connections:
            self.connections[user_id] = set()
        self.connections[user_id].add(ws)
        logger.info("WS connected: user=%s total=%d", user_id, len(self.connections[user_id]))

    def disconnect(self, user_id: str, ws: WebSocket):
        if user_id in self.connections:
            self.connections[user_id].discard(ws)
            if not self.connections[user_id]:
                del self.connections[user_id]

    # --- Local delivery (same worker only) ---

    async def _local_send_to_user(self, user_id: str, data: dict):
        conns = self.connections.get(user_id, set())
        dead = []
        for ws in conns:
            try:
                await ws.send_json(data)
            except Exception:
                dead.append(ws)
        for ws in dead:
            conns.discard(ws)

    async def _local_broadcast_all(self, data: dict, exclude_user_id: str | None = None):
        for user_id, conns in list(self.connections.items()):
            if user_id == exclude_user_id:
                continue
            dead = []
            for ws in conns:
                try:
                    await ws.send_json(data)
                except Exception:
                    dead.append(ws)
            for ws in dead:
                conns.discard(ws)

    # --- Public API (goes through Redis pub/sub) ---

    async def send_to_user(self, user_id: str, data: dict):
        """Send to a specific user across all workers."""
        await _publish({"target": f"user:{user_id}", "payload": data})

    async def broadcast_all(self, data: dict, exclude_user_id: str | None = None):
        """Broadcast to all users across all workers."""
        await _publish({"target": "all", "payload": data, "exclude": exclude_user_id})


manager = ConnectionManager()


# ---------- WebSocket endpoint ----------


async def _get_user_from_token(token: str) -> str | None:
    user_id = decode_token(token)
    if not user_id:
        return None
    async with async_session() as db:
        result = await db.execute(
            select(User.id).where(User.id == user_id, User.is_blocked == False)  # noqa: E712
        )
        return result.scalar_one_or_none()


_CHAT_HANDLERS: dict[str, str] = {
    "read": "_handle_mark_read",
}


async def _dispatch_chat_message(user_id: str, data: dict, ws: WebSocket):
    msg_type = data.get("type")
    if msg_type == "message":
        await _handle_send_message(user_id, data, ws)
        return
    if msg_type == "ping":
        await ws.send_json({"type": "pong"})
        return
    handler_name = _CHAT_HANDLERS.get(msg_type)
    if handler_name:
        handler = globals()[handler_name]
        await handler(user_id, data)


async def _ws_cleanup(uid: str, ws: WebSocket):
    manager.disconnect(uid, ws)


def _extract_ws_token(ws: WebSocket) -> str | None:
    """Extract auth token from query param (deprecated — prefer auth message)."""
    token = ws.query_params.get("token")
    if token:
        logger.warning("WS auth via query param is deprecated — use auth message instead")
    return token


@router.websocket("/ws/chat")
async def ws_chat(ws: WebSocket):
    from app.utils.ws_rate_limit import consume_ws_slot, ws_client_ip

    ip = ws_client_ip(
        dict(ws.headers), ws.client.host if ws.client else None,
    )
    if not consume_ws_slot(ip):
        await ws.close(code=1008, reason="rate limit exceeded")
        return

    await ws.accept()
    # Auth via first message: {"type": "auth", "token": "..."}
    token = _extract_ws_token(ws)
    if not token:
        try:
            first_msg = await asyncio.wait_for(ws.receive_json(), timeout=5)
            if first_msg.get("type") == "auth":
                token = first_msg.get("token")
        except Exception:
            logger.debug("WS auth handshake failed — no token received")
    if not token:
        await ws.close(code=4001, reason="Missing token")
        return
    user_id = await _get_user_from_token(token)
    if not user_id:
        await ws.close(code=4001, reason="Invalid token")
        return
    await ws.send_json({"type": "auth_ok"})
    manager.connect_ws(user_id, ws)
    try:
        while True:
            await _dispatch_chat_message(user_id, await ws.receive_json(), ws)
    except WebSocketDisconnect:
        pass
    except Exception as e:
        logger.exception("WS error for user %s: %s", user_id, e)
    finally:
        await _ws_cleanup(user_id, ws)


# ---------- Message handlers ----------


async def _handle_send_message(sender_id: str, data: dict, ws: WebSocket):
    invitation_id = data.get("invitation_id")
    text = (data.get("text") or "").strip()
    if not invitation_id or not text:
        return

    async with async_session() as db:
        inv_r = await db.execute(select(InterviewInvitation).where(InterviewInvitation.id == invitation_id))
        invitation = inv_r.scalar_one_or_none()
        if not invitation:
            return
        if sender_id not in (invitation.employer_id, invitation.candidate_id):
            return
        if invitation.status not in ("accepted", "pending"):
            return

        msg = Message(invitation_id=invitation_id, sender_id=sender_id, text=text)
        db.add(msg)
        await db.commit()
        await db.refresh(msg)

        sender_r = await db.execute(select(User.name).where(User.id == sender_id))
        sender_name = sender_r.scalar_one_or_none() or ""

    payload = {
        "type": "new_message",
        "invitation_id": invitation_id,
        "message": {
            "id": msg.id,
            "sender_id": sender_id,
            "sender_name": sender_name,
            "text": msg.text,
            "is_read": False,
            "created_at": msg.created_at.isoformat() if msg.created_at else None,
        },
    }

    receiver_id = invitation.candidate_id if sender_id == invitation.employer_id else invitation.employer_id

    await manager.send_to_user(receiver_id, payload)

    payload_mine = {**payload, "message": {**payload["message"], "is_mine": True}}
    await manager.send_to_user(sender_id, payload_mine)


async def _handle_mark_read(user_id: str, data: dict):
    invitation_id = data.get("invitation_id")
    if not invitation_id:
        return

    async with async_session() as db:
        inv_r = await db.execute(select(InterviewInvitation).where(InterviewInvitation.id == invitation_id))
        invitation = inv_r.scalar_one_or_none()
        if not invitation or user_id not in (invitation.employer_id, invitation.candidate_id):
            return

        result = await db.execute(
            select(Message).where(
                Message.invitation_id == invitation_id,
                Message.sender_id != user_id,
                Message.is_read == False,
            )
        )
        unread = result.scalars().all()
        if not unread:
            return
        for m in unread:
            m.is_read = True
        await db.commit()

    other_id = invitation.candidate_id if user_id == invitation.employer_id else invitation.employer_id
    await manager.send_to_user(
        other_id,
        {
            "type": "messages_read",
            "invitation_id": invitation_id,
        },
    )


# ---------- Channel broadcast helpers ----------


async def broadcast_channel_message(
    channel_slug: str,
    message_data: dict,
    sender_id: str,
    visible_only_to_user_id: str | None = None,
):
    mention_ids = [
        m.get("user_id")
        for m in (message_data.get("mentions") or [])
        if m.get("user_id")
    ]
    if visible_only_to_user_id:
        payload = {
            "type": "new_channel_message",
            "channel_slug": channel_slug,
            "message": {**message_data, "is_mine": visible_only_to_user_id == sender_id},
            "mentions": mention_ids,
        }
        await manager.send_to_user(visible_only_to_user_id, payload)
        return

    payload_others = {
        "type": "new_channel_message",
        "channel_slug": channel_slug,
        "message": {**message_data, "is_mine": False},
        "mentions": mention_ids,
    }
    await manager.broadcast_all(payload_others, exclude_user_id=sender_id)

    payload_mine = {
        "type": "new_channel_message",
        "channel_slug": channel_slug,
        "message": {**message_data, "is_mine": True},
        "mentions": mention_ids,
    }
    await manager.send_to_user(sender_id, payload_mine)

    _push_channel_message(channel_slug, message_data, sender_id)


def _channel_push_preview(message_data: dict) -> str:
    """Short notification body for a channel message."""
    txt = message_data.get("text")
    if txt:
        markers = {"__POLL__": "📊 Опрос", "__LOCATION__": "📍 Местоположение",
                   "__VACANCY__": "💼 Вакансия"}
        for prefix, label in markers.items():
            if txt.startswith(prefix):
                return label
        return txt[:120]
    return {"voice": "🎤 Голосовое сообщение",
            "video_note": "📹 Видео"}.get(message_data.get("message_type"), "📎 Файл")


def _push_channel_message(channel_slug: str, message_data: dict, sender_id: str) -> None:
    """Fire a background web-push to channel subscribers who haven't muted it.

    The service worker drops the banner for users with the app focused, so an
    active reader is not notified twice.
    """
    from app.services.push_service import notify_channel_push  # noqa: PLC0415

    asyncio.create_task(notify_channel_push(
        channel_slug,
        sender_id,
        message_data.get("sender_name") or "Сообщество",
        _channel_push_preview(message_data),
    ))


async def broadcast_channel_reaction(channel_slug: str, message_id: int, db):
    from app.models.channel import ChannelMessageReaction

    reaction_rows = await db.execute(
        select(
            ChannelMessageReaction.emoji,
            func.count().label("cnt"),
        )
        .where(ChannelMessageReaction.message_id == message_id)
        .group_by(ChannelMessageReaction.emoji)
    )
    reactions = [{"emoji": e, "count": c} for e, c in reaction_rows.fetchall()]
    payload = {
        "type": "channel_reaction",
        "channel_slug": channel_slug,
        "message_id": message_id,
        "reactions": reactions,
    }
    await manager.broadcast_all(payload)


async def broadcast_channel_edit(channel_slug: str, message_id: int, text: str):
    payload = {
        "type": "channel_message_edited",
        "channel_slug": channel_slug,
        "message_id": message_id,
        "text": text,
    }
    await manager.broadcast_all(payload)


async def broadcast_channel_delete(channel_slug: str, message_id: int):
    payload = {
        "type": "channel_message_deleted",
        "channel_slug": channel_slug,
        "message_id": message_id,
    }
    await manager.broadcast_all(payload)


async def notify_shop_order_update(
    user_id: str, order_id: str, status: str, order_number: str
):
    payload = {
        "type": "shop_order_update",
        "order_id": order_id,
        "order_status": status,
        "order_number": order_number,
    }
    await manager.send_to_user(user_id, payload)


async def broadcast_side_job_unread(user_id: str) -> None:
    """Tell a user their side-job notification badge should bump."""
    await manager.send_to_user(user_id, {"type": "side_job_notification"})


async def notify_invitation_update(invitation_id: int, status: str, employer_id: str, candidate_id: str):
    vacancy_title = None
    try:
        async with async_session() as db:
            from app.models.vacancy import Vacancy

            inv_r = await db.execute(
                select(InterviewInvitation.vacancy_id).where(InterviewInvitation.id == invitation_id)
            )
            vacancy_id = inv_r.scalar_one_or_none()
            if vacancy_id:
                vac_r = await db.execute(select(Vacancy.title).where(Vacancy.id == vacancy_id))
                vacancy_title = vac_r.scalar_one_or_none()
    except Exception as exc:
        logger.debug("Failed to fetch vacancy title for invitation WS notification", exc_info=exc)

    payload = {
        "type": "invitation_update",
        "invitation_id": invitation_id,
        "status": status,
        "vacancy_title": vacancy_title,
    }
    await manager.send_to_user(employer_id, payload)
    await manager.send_to_user(candidate_id, payload)


