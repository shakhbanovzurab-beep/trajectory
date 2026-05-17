"""Persistent in-app notifications. Email/push fan-out is wired in Phase 3."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import func, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.notification import Notification


async def create(
    db: AsyncSession,
    *,
    user_id: str,
    kind: str,
    title: str,
    body: str | None = None,
    link_url: str | None = None,
    payload: dict | None = None,
) -> Notification:
    note = Notification(
        user_id=user_id,
        kind=kind,
        title=title,
        body=body,
        link_url=link_url,
        payload=payload or {},
    )
    db.add(note)
    return note


async def fan_out(
    db: AsyncSession,
    user_ids: list[str],
    *,
    kind: str,
    title: str,
    body: str | None = None,
    link_url: str | None = None,
    payload: dict | None = None,
) -> list[Notification]:
    rows: list[Notification] = []
    for uid in user_ids:
        rows.append(
            await create(
                db,
                user_id=uid,
                kind=kind,
                title=title,
                body=body,
                link_url=link_url,
                payload=payload,
            )
        )
    return rows


async def list_inbox(
    db: AsyncSession,
    user_id: str,
    *,
    only_unread: bool = False,
    limit: int = 50,
    offset: int = 0,
) -> list[Notification]:
    stmt = select(Notification).where(Notification.user_id == user_id)
    if only_unread:
        stmt = stmt.where(Notification.is_read.is_(False))
    stmt = stmt.order_by(Notification.created_at.desc()).limit(limit).offset(offset)
    rows = await db.execute(stmt)
    return list(rows.scalars())


async def unread_count(db: AsyncSession, user_id: str) -> int:
    stmt = select(func.count()).select_from(Notification).where(
        Notification.user_id == user_id,
        Notification.is_read.is_(False),
    )
    return int((await db.execute(stmt)).scalar_one() or 0)


async def mark_read(db: AsyncSession, user_id: str, notification_id: int) -> Notification:
    note = (
        await db.execute(
            select(Notification).where(
                Notification.id == notification_id,
                Notification.user_id == user_id,
            )
        )
    ).scalar_one_or_none()
    if not note:
        raise HTTPException(404, "Уведомление не найдено")
    note.is_read = True
    note.read_at = datetime.now(timezone.utc)
    return note


_SIDE_JOB_LINK = "/side-jobs/%"


async def unread_count_side_jobs(db: AsyncSession, user_id: str) -> int:
    stmt = select(func.count()).select_from(Notification).where(
        Notification.user_id == user_id,
        Notification.is_read.is_(False),
        Notification.link_url.like(_SIDE_JOB_LINK),
    )
    return int((await db.execute(stmt)).scalar_one() or 0)


async def mark_read_side_jobs(db: AsyncSession, user_id: str) -> int:
    stmt = (
        update(Notification)
        .where(
            Notification.user_id == user_id,
            Notification.is_read.is_(False),
            Notification.link_url.like(_SIDE_JOB_LINK),
        )
        .values(is_read=True, read_at=datetime.now(timezone.utc))
    )
    return int((await db.execute(stmt)).rowcount or 0)


async def mark_all_read(db: AsyncSession, user_id: str) -> int:
    now = datetime.now(timezone.utc)
    stmt = (
        update(Notification)
        .where(Notification.user_id == user_id, Notification.is_read.is_(False))
        .values(is_read=True, read_at=now)
    )
    result = await db.execute(stmt)
    return int(result.rowcount or 0)
