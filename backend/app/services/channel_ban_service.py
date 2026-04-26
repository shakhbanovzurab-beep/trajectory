"""Бан пользователя в канале — запрещает писать (читать всё ещё можно).

Бан накладывает только модератор/админ/superadmin. Тенант-проверка
выполняется через `channel_service.get_or_404` — недоступный канал = 404.
"""

from __future__ import annotations

from fastapi import HTTPException, status
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.channel_ban import ChannelBan
from app.models.user import User, UserRole
from app.services import channel_service

_MOD_ROLES = {UserRole.admin, UserRole.moderator, UserRole.superadmin}


def _ensure_moderator(user: User) -> None:
    if user.role not in _MOD_ROLES:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Только для модераторов")


async def is_banned(session: AsyncSession, channel_id: int, user_id: int) -> bool:
    result = await session.execute(
        select(ChannelBan.id).where(
            ChannelBan.channel_id == channel_id, ChannelBan.user_id == user_id
        )
    )
    return result.scalar_one_or_none() is not None


async def list_bans(
    session: AsyncSession, current: User, slug: str
) -> list[ChannelBan]:
    _ensure_moderator(current)
    channel = await channel_service.get_or_404(session, current, slug)
    result = await session.execute(
        select(ChannelBan)
        .where(ChannelBan.channel_id == channel.id)
        .order_by(ChannelBan.id.desc())
    )
    return list(result.scalars())


async def ban_user(
    session: AsyncSession,
    current: User,
    slug: str,
    target_user_id: int,
    reason: str,
) -> ChannelBan:
    _ensure_moderator(current)
    channel = await channel_service.get_or_404(session, current, slug)
    if target_user_id == current.id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Нельзя забанить себя")
    target = await session.get(User, target_user_id)
    if target is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Пользователь не найден")
    if target.role in _MOD_ROLES:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Нельзя забанить модератора")
    ban = ChannelBan(
        channel_id=channel.id,
        user_id=target_user_id,
        banned_by=current.id,
        reason=reason[:255],
    )
    session.add(ban)
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        existing = await session.execute(
            select(ChannelBan).where(
                ChannelBan.channel_id == channel.id,
                ChannelBan.user_id == target_user_id,
            )
        )
        record = existing.scalar_one_or_none()
        if record is None:
            raise HTTPException(status.HTTP_409_CONFLICT, "Конфликт бана") from None
        return record
    await session.refresh(ban)
    return ban


async def unban_user(
    session: AsyncSession, current: User, slug: str, target_user_id: int
) -> None:
    _ensure_moderator(current)
    channel = await channel_service.get_or_404(session, current, slug)
    await session.execute(
        delete(ChannelBan).where(
            ChannelBan.channel_id == channel.id,
            ChannelBan.user_id == target_user_id,
        )
    )
    await session.commit()
