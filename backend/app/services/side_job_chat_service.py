"""Private side-job chat service — confidential messages, isolated from channels.

Messages live in their own ``side_job_messages`` table and are only reachable
through the side-job endpoints, which enforce participant access. Files are
stored in S3 and surfaced as short-lived presigned URLs.
"""

from __future__ import annotations

import logging

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.side_job_message import SideJobMessage
from app.models.user import User
from app.services import s3_service

logger = logging.getLogger(__name__)

_MAX_LIMIT = 100


def _safe_presigned_url(s3_key: str | None) -> str | None:
    if not s3_key:
        return None
    try:
        return s3_service.generate_public_url(s3_key)
    except Exception as exc:
        logger.debug("Failed to presign side-job file %s", s3_key, exc_info=exc)
        return None


async def list_messages(
    db: AsyncSession, job_id: str, after_id: int = 0, limit: int = 50,
) -> list[SideJobMessage]:
    stmt = (
        select(SideJobMessage)
        .where(SideJobMessage.side_job_id == job_id, SideJobMessage.id > after_id)
        .order_by(SideJobMessage.id.asc())
        .limit(min(limit, _MAX_LIMIT))
    )
    return list((await db.execute(stmt)).scalars().all())


async def add_message(
    db: AsyncSession,
    *,
    job_id: str,
    sender_id: str,
    text: str | None = None,
    file_url: str | None = None,
    file_name: str | None = None,
    file_size: int | None = None,
    file_content_type: str | None = None,
) -> SideJobMessage:
    msg = SideJobMessage(
        side_job_id=job_id,
        sender_id=sender_id,
        text=text,
        file_url=file_url,
        file_name=file_name,
        file_size=file_size,
        file_content_type=file_content_type,
    )
    db.add(msg)
    await db.flush()
    return msg


async def _sender_names(db: AsyncSession, sender_ids: set[str]) -> dict[str, str]:
    if not sender_ids:
        return {}
    rows = await db.execute(select(User.id, User.name).where(User.id.in_(sender_ids)))
    return {uid: name for uid, name in rows.fetchall()}


def _to_dict(msg: SideJobMessage, sender_name: str | None) -> dict[str, object]:
    return {
        "id": msg.id,
        "side_job_id": msg.side_job_id,
        "sender_id": msg.sender_id,
        "sender_name": sender_name,
        "text": msg.text,
        "file_url": _safe_presigned_url(msg.file_url),
        "file_name": msg.file_name,
        "file_size": msg.file_size,
        "file_content_type": msg.file_content_type,
        "created_at": msg.created_at.isoformat() if msg.created_at else None,
    }


async def serialize(db: AsyncSession, messages: list[SideJobMessage]) -> list[dict[str, object]]:
    names = await _sender_names(db, {m.sender_id for m in messages})
    return [_to_dict(m, names.get(m.sender_id)) for m in messages]


async def serialize_one(db: AsyncSession, msg: SideJobMessage) -> dict[str, object]:
    names = await _sender_names(db, {msg.sender_id})
    return _to_dict(msg, names.get(msg.sender_id))
