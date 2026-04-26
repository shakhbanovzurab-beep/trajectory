"""Каналы коммьюнити: видны только своему вузу.

Только админы и superadmin могут писать в `admin_only`-канал. Остальные
— читают. Реакции: один (msg, user, emoji) — повторное добавление того
же эмоджи удаляет его (toggle).
"""

from collections import defaultdict
from collections.abc import Iterable
from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import and_, delete, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.channel import Channel
from app.models.channel_ban import ChannelBan
from app.models.channel_message import (
    ChannelMessage,
    ChannelMessageReaction,
    ChannelMute,
    ChannelRead,
)
from app.models.user import User, UserRole
from app.schemas.channel import ReactionSummary
from app.services import mentions_service
from app.services.realtime import broadcast

_WRITER_ROLES = {UserRole.admin, UserRole.moderator, UserRole.superadmin}


def _can_post(user: User, channel: Channel) -> bool:
    if not channel.admin_only:
        return True
    return user.role in _WRITER_ROLES


async def _visible_query(user: User):
    if user.university_id is not None:
        return select(Channel).where(
            or_(
                Channel.university_id == user.university_id,
                Channel.university_id.is_(None),
            )
        )
    return select(Channel).where(Channel.university_id.is_(None))


async def get_or_404(session: AsyncSession, user: User, slug: str) -> Channel:
    base = await _visible_query(user)
    result = await session.execute(base.where(Channel.slug == slug))
    channel = result.scalar_one_or_none()
    if channel is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Канал не найден")
    return channel


async def list_for_user(session: AsyncSession, user: User) -> list[Channel]:
    base = await _visible_query(user)
    result = await session.execute(base.order_by(Channel.sort_order, Channel.id))
    return list(result.scalars())


async def unread_counts(
    session: AsyncSession, user: User, channels: Iterable[Channel]
) -> dict[int, int]:
    channel_ids = [c.id for c in channels]
    if not channel_ids:
        return {}
    last_read_result = await session.execute(
        select(ChannelRead.channel_id, ChannelRead.last_read_message_id).where(
            ChannelRead.user_id == user.id, ChannelRead.channel_id.in_(channel_ids)
        )
    )
    last_read = {row[0]: row[1] for row in last_read_result}
    cutoff_clauses = [
        and_(
            ChannelMessage.channel_id == channel_id,
            ChannelMessage.id > last_read.get(channel_id, 0),
        )
        for channel_id in channel_ids
    ]
    counts_result = await session.execute(
        select(ChannelMessage.channel_id, func.count(ChannelMessage.id))
        .where(
            ChannelMessage.sender_id != user.id,
            or_(*cutoff_clauses),
        )
        .group_by(ChannelMessage.channel_id)
    )
    result: dict[int, int] = {channel_id: 0 for channel_id in channel_ids}
    for channel_id, count in counts_result:
        result[channel_id] = int(count)
    return result


async def muted_set(
    session: AsyncSession, user: User, channels: Iterable[Channel]
) -> set[int]:
    channel_ids = [c.id for c in channels]
    if not channel_ids:
        return set()
    result = await session.execute(
        select(ChannelMute.channel_id).where(
            ChannelMute.user_id == user.id, ChannelMute.channel_id.in_(channel_ids)
        )
    )
    return {row[0] for row in result}


async def last_messages(
    session: AsyncSession, channels: Iterable[Channel]
) -> dict[int, ChannelMessage]:
    channel_ids = [c.id for c in channels]
    if not channel_ids:
        return {}
    result = await session.execute(
        select(
            ChannelMessage.channel_id,
            func.max(ChannelMessage.id).label("last_id"),
        )
        .where(ChannelMessage.channel_id.in_(channel_ids))
        .group_by(ChannelMessage.channel_id)
    )
    last_ids = [row.last_id for row in result]
    if not last_ids:
        return {}
    rows = await session.execute(
        select(ChannelMessage).where(ChannelMessage.id.in_(last_ids))
    )
    return {msg.channel_id: msg for msg in rows.scalars()}


async def members_counts(
    session: AsyncSession, channels: Iterable[Channel]
) -> dict[int, int]:
    """Сколько пользователей видят канал. Считаем по university_id канала
    (NULL канал = вся платформа). Возвращаем dict {channel_id: count}."""
    out: dict[int, int] = {}
    by_uni: dict[int | None, list[int]] = defaultdict(list)
    for ch in channels:
        by_uni[ch.university_id].append(ch.id)
    for uni_id, ch_ids in by_uni.items():
        query = select(func.count(User.id)).where(User.is_active.is_(True))
        if uni_id is not None:
            query = query.where(User.university_id == uni_id)
        result = await session.execute(query)
        count = int(result.scalar_one() or 0)
        for ch_id in ch_ids:
            out[ch_id] = count
    return out


async def list_messages(
    session: AsyncSession, user: User, slug: str, limit: int = 100
) -> list[ChannelMessage]:
    channel = await get_or_404(session, user, slug)
    result = await session.execute(
        select(ChannelMessage)
        .where(ChannelMessage.channel_id == channel.id)
        .order_by(ChannelMessage.id.asc())
        .limit(limit)
    )
    return list(result.scalars())


async def _ensure_not_banned(
    session: AsyncSession, channel_id: int, user_id: int
) -> None:
    result = await session.execute(
        select(ChannelBan.id).where(
            ChannelBan.channel_id == channel_id, ChannelBan.user_id == user_id
        )
    )
    if result.scalar_one_or_none() is not None:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Вы забанены в этом канале")


async def _channel_subscriber_ids(
    session: AsyncSession, channel: Channel, exclude: int
) -> list[int]:
    """Кому пушим broadcast: все юзеры того же вуза (для NULL-channel —
    все активные). Mute не исключаем — клиент сам решит подсветить."""
    query = select(User.id).where(User.is_active.is_(True), User.id != exclude)
    if channel.university_id is not None:
        query = query.where(User.university_id == channel.university_id)
    result = await session.execute(query)
    return [row[0] for row in result]


async def send_message(
    session: AsyncSession,
    user: User,
    slug: str,
    body: str,
    reply_to_id: int | None,
) -> ChannelMessage:
    channel = await get_or_404(session, user, slug)
    if not _can_post(user, channel):
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Канал только для чтения")
    await _ensure_not_banned(session, channel.id, user.id)
    if reply_to_id is not None:
        parent = await session.get(ChannelMessage, reply_to_id)
        if parent is None or parent.channel_id != channel.id:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Невалидный reply_to")
    mention_ids = await mentions_service.parse_and_resolve(
        session, body, user.university_id
    )
    message = ChannelMessage(
        channel_id=channel.id,
        sender_id=user.id,
        body=body,
        reply_to_id=reply_to_id,
        mentions=mention_ids,
    )
    session.add(message)
    await session.commit()
    await session.refresh(message)
    recipients = await _channel_subscriber_ids(session, channel, exclude=user.id)
    await broadcast(
        recipients,
        {
            "type": "channel.message",
            "channel_slug": channel.slug,
            "message_id": message.id,
            "sender_id": user.id,
            "mentions": mention_ids,
        },
    )
    return message


async def delete_message(
    session: AsyncSession, user: User, message_id: int
) -> None:
    message = await session.get(ChannelMessage, message_id)
    if message is None or message.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Сообщение не найдено")
    channel = await session.get(Channel, message.channel_id)
    if channel is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Канал не найден")
    is_owner = message.sender_id == user.id
    is_moderator = user.role in _WRITER_ROLES
    if not is_owner and not is_moderator:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Нельзя удалить чужое сообщение")
    message.deleted_at = datetime.now(UTC)
    message.body = ""
    await session.commit()
    recipients = await _channel_subscriber_ids(session, channel, exclude=user.id)
    await broadcast(
        recipients,
        {
            "type": "channel.deleted",
            "channel_slug": channel.slug,
            "message_id": message.id,
        },
    )


async def list_members(session: AsyncSession, user: User, slug: str) -> list[User]:
    channel = await get_or_404(session, user, slug)
    query = select(User).where(User.is_active.is_(True))
    if channel.university_id is not None:
        query = query.where(User.university_id == channel.university_id)
    query = query.order_by(User.full_name).limit(200)
    result = await session.execute(query)
    return list(result.scalars())


async def react(
    session: AsyncSession, user: User, message_id: int, emoji: str
) -> None:
    message = await session.get(ChannelMessage, message_id)
    if message is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Сообщение не найдено")
    channel = await session.get(Channel, message.channel_id)
    if channel is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Канал не найден")
    # Проверяем видимость канала пользователю.
    base = await _visible_query(user)
    visible = await session.execute(base.where(Channel.id == channel.id))
    if visible.scalar_one_or_none() is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Канал не найден")
    existing = await session.execute(
        select(ChannelMessageReaction).where(
            ChannelMessageReaction.message_id == message_id,
            ChannelMessageReaction.user_id == user.id,
            ChannelMessageReaction.emoji == emoji,
        )
    )
    record = existing.scalar_one_or_none()
    if record:
        await session.delete(record)
        await session.commit()
        await _broadcast_reaction(session, channel, message_id, user.id, emoji, "off")
        return
    session.add(
        ChannelMessageReaction(message_id=message_id, user_id=user.id, emoji=emoji)
    )
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        return
    await _broadcast_reaction(session, channel, message_id, user.id, emoji, "on")


async def _broadcast_reaction(
    session: AsyncSession,
    channel: Channel,
    message_id: int,
    user_id: int,
    emoji: str,
    state: str,
) -> None:
    recipients = await _channel_subscriber_ids(session, channel, exclude=user_id)
    await broadcast(
        recipients,
        {
            "type": "channel.reaction",
            "channel_slug": channel.slug,
            "message_id": message_id,
            "emoji": emoji,
            "state": state,
            "user_id": user_id,
        },
    )


async def reactions_for_messages(
    session: AsyncSession, user_id: int, message_ids: list[int]
) -> dict[int, list[ReactionSummary]]:
    if not message_ids:
        return {}
    result = await session.execute(
        select(
            ChannelMessageReaction.message_id,
            ChannelMessageReaction.emoji,
            ChannelMessageReaction.user_id,
        ).where(ChannelMessageReaction.message_id.in_(message_ids))
    )
    grouped: dict[int, dict[str, list[int]]] = defaultdict(lambda: defaultdict(list))
    for message_id, emoji, uid in result:
        grouped[message_id][emoji].append(uid)
    out: dict[int, list[ReactionSummary]] = {}
    for message_id, emojis in grouped.items():
        out[message_id] = [
            ReactionSummary(emoji=e, count=len(uids), by_me=user_id in uids)
            for e, uids in sorted(emojis.items())
        ]
    return out


async def mark_read(
    session: AsyncSession, user: User, slug: str, last_read_message_id: int
) -> None:
    channel = await get_or_404(session, user, slug)
    existing = await session.execute(
        select(ChannelRead).where(
            ChannelRead.user_id == user.id, ChannelRead.channel_id == channel.id
        )
    )
    record = existing.scalar_one_or_none()
    if record is None:
        session.add(
            ChannelRead(
                user_id=user.id,
                channel_id=channel.id,
                last_read_message_id=last_read_message_id,
            )
        )
    elif last_read_message_id > record.last_read_message_id:
        record.last_read_message_id = last_read_message_id
    await session.commit()


async def toggle_mute(session: AsyncSession, user: User, slug: str) -> bool:
    channel = await get_or_404(session, user, slug)
    existing = await session.execute(
        select(ChannelMute).where(
            ChannelMute.user_id == user.id, ChannelMute.channel_id == channel.id
        )
    )
    record = existing.scalar_one_or_none()
    if record:
        await session.execute(
            delete(ChannelMute).where(
                and_(
                    ChannelMute.user_id == user.id,
                    ChannelMute.channel_id == channel.id,
                )
            )
        )
        await session.commit()
        return False
    session.add(ChannelMute(user_id=user.id, channel_id=channel.id))
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
    return True
