"""Direct-сообщения 1-to-1.

Каждый тред однозначно определяется парой `(min(a, b), max(a, b))` —
независимо от того, кто его открывает. Контекст (опциональный
application_id) сохраняется при первом ensure_thread.
"""

from collections import defaultdict
from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import and_, func, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.application import Application
from app.models.direct_message import DirectMessage
from app.models.direct_message_reaction import DirectMessageReaction
from app.models.direct_thread import DirectThread
from app.models.user import User
from app.schemas.channel import ReactionSummary
from app.services import mentions_service
from app.services.realtime import broadcast


def _ordered_pair(a: int, b: int) -> tuple[int, int]:
    return (a, b) if a < b else (b, a)


async def _peer_or_404(session: AsyncSession, peer_id: int, current_id: int) -> User:
    if peer_id == current_id:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Нельзя написать самому себе")
    peer = await session.get(User, peer_id)
    if peer is None or not peer.is_active:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Пользователь не найден")
    return peer


async def _validate_application_link(
    session: AsyncSession, application_id: int, current_id: int, peer_id: int
) -> None:
    """application_id принимаем только если current+peer — реальные стороны
    отклика (студент/работодатель данной вакансии). Иначе 403 — нельзя
    использовать чужой application как контекст для чата."""
    application = await session.get(Application, application_id)
    if application is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Отклик не найден")
    if current_id != application.student_id and peer_id != application.student_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Чужой отклик")
    from app.models.vacancy import Vacancy

    vacancy = await session.get(Vacancy, application.vacancy_id)
    if vacancy is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Вакансия не найдена")
    if current_id != vacancy.employer_id and peer_id != vacancy.employer_id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Чужой отклик")


async def ensure_thread(
    session: AsyncSession,
    current: User,
    peer_id: int,
    application_id: int | None = None,
) -> DirectThread:
    peer = await _peer_or_404(session, peer_id, current.id)
    if application_id is not None:
        await _validate_application_link(session, application_id, current.id, peer.id)
    a, b = _ordered_pair(current.id, peer.id)
    result = await session.execute(
        select(DirectThread).where(
            DirectThread.user_a_id == a, DirectThread.user_b_id == b
        )
    )
    thread = result.scalar_one_or_none()
    if thread:
        if application_id is not None and thread.application_id is None:
            thread.application_id = application_id
            await session.commit()
            await session.refresh(thread)
        return thread
    thread = DirectThread(user_a_id=a, user_b_id=b, application_id=application_id)
    session.add(thread)
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        result = await session.execute(
            select(DirectThread).where(
                DirectThread.user_a_id == a, DirectThread.user_b_id == b
            )
        )
        existing = result.scalar_one_or_none()
        if existing is None:
            raise HTTPException(status.HTTP_409_CONFLICT, "Конфликт треда") from None
        return existing
    await session.refresh(thread)
    return thread


def _thread_includes_user(thread: DirectThread, user_id: int) -> bool:
    return user_id in (thread.user_a_id, thread.user_b_id)


async def _get_thread_for_user(
    session: AsyncSession, thread_id: int, user_id: int
) -> DirectThread:
    thread = await session.get(DirectThread, thread_id)
    if thread is None or not _thread_includes_user(thread, user_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Тред не найден")
    return thread


async def list_threads(session: AsyncSession, current: User) -> list[DirectThread]:
    result = await session.execute(
        select(DirectThread)
        .where(or_(DirectThread.user_a_id == current.id, DirectThread.user_b_id == current.id))
        .order_by(DirectThread.last_message_at.desc().nullslast(), DirectThread.id.desc())
    )
    return list(result.scalars())


async def list_messages(
    session: AsyncSession, current: User, thread_id: int, limit: int = 100
) -> list[DirectMessage]:
    await _get_thread_for_user(session, thread_id, current.id)
    result = await session.execute(
        select(DirectMessage)
        .where(DirectMessage.thread_id == thread_id)
        .order_by(DirectMessage.id.asc())
        .limit(limit)
    )
    return list(result.scalars())


async def send_message(
    session: AsyncSession,
    current: User,
    thread_id: int,
    body: str,
    reply_to_id: int | None = None,
) -> DirectMessage:
    thread = await _get_thread_for_user(session, thread_id, current.id)
    if reply_to_id is not None:
        parent = await session.get(DirectMessage, reply_to_id)
        if parent is None or parent.thread_id != thread.id:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "Невалидный reply_to")
    now = datetime.now(UTC)
    mention_ids = await mentions_service.parse_and_resolve(
        session, body, current.university_id
    )
    message = DirectMessage(
        thread_id=thread.id,
        sender_id=current.id,
        body=body,
        reply_to_id=reply_to_id,
        mentions=mention_ids,
    )
    thread.last_message_at = now
    session.add(message)
    await session.commit()
    await session.refresh(message)
    peer_id = thread.user_b_id if thread.user_a_id == current.id else thread.user_a_id
    await broadcast(
        [peer_id],
        {
            "type": "dm.message",
            "thread_id": thread.id,
            "message_id": message.id,
            "sender_id": current.id,
            "mentions": mention_ids,
        },
    )
    return message


async def delete_message(
    session: AsyncSession, current: User, message_id: int
) -> None:
    message = await session.get(DirectMessage, message_id)
    if message is None or message.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Сообщение не найдено")
    if message.sender_id != current.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Нельзя удалить чужое сообщение")
    thread = await _get_thread_for_user(session, message.thread_id, current.id)
    message.deleted_at = datetime.now(UTC)
    message.body = ""
    await session.commit()
    peer_id = thread.user_b_id if thread.user_a_id == current.id else thread.user_a_id
    await broadcast(
        [peer_id],
        {
            "type": "dm.deleted",
            "thread_id": thread.id,
            "message_id": message.id,
        },
    )


async def mark_thread_read(session: AsyncSession, current: User, thread_id: int) -> int:
    """Помечает все непрочитанные входящие сообщения треда как прочитанные."""
    await _get_thread_for_user(session, thread_id, current.id)
    now = datetime.now(UTC)
    result = await session.execute(
        select(DirectMessage).where(
            and_(
                DirectMessage.thread_id == thread_id,
                DirectMessage.sender_id != current.id,
                DirectMessage.is_read.is_(False),
            )
        )
    )
    count = 0
    for msg in result.scalars():
        msg.is_read = True
        msg.read_at = now
        count += 1
    if count:
        await session.commit()
    return count


async def react_to_message(
    session: AsyncSession, current: User, message_id: int, emoji: str
) -> None:
    message = await session.get(DirectMessage, message_id)
    if message is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Сообщение не найдено")
    thread = await _get_thread_for_user(session, message.thread_id, current.id)
    existing = await session.execute(
        select(DirectMessageReaction).where(
            DirectMessageReaction.message_id == message_id,
            DirectMessageReaction.user_id == current.id,
            DirectMessageReaction.emoji == emoji,
        )
    )
    record = existing.scalar_one_or_none()
    if record:
        await session.delete(record)
        await session.commit()
        await _broadcast_dm_reaction(thread, current.id, message_id, emoji, "off")
        return
    session.add(
        DirectMessageReaction(message_id=message_id, user_id=current.id, emoji=emoji)
    )
    try:
        await session.commit()
    except IntegrityError:
        await session.rollback()
        return
    await _broadcast_dm_reaction(thread, current.id, message_id, emoji, "on")


async def _broadcast_dm_reaction(
    thread: DirectThread,
    user_id: int,
    message_id: int,
    emoji: str,
    state: str,
) -> None:
    peer_id = thread.user_b_id if thread.user_a_id == user_id else thread.user_a_id
    await broadcast(
        [peer_id],
        {
            "type": "dm.reaction",
            "thread_id": thread.id,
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
            DirectMessageReaction.message_id,
            DirectMessageReaction.emoji,
            DirectMessageReaction.user_id,
        ).where(DirectMessageReaction.message_id.in_(message_ids))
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


async def unread_counts(
    session: AsyncSession, current: User, thread_ids: list[int]
) -> dict[int, int]:
    if not thread_ids:
        return {}
    result = await session.execute(
        select(DirectMessage.thread_id, func.count(DirectMessage.id))
        .where(
            DirectMessage.thread_id.in_(thread_ids),
            DirectMessage.sender_id != current.id,
            DirectMessage.is_read.is_(False),
        )
        .group_by(DirectMessage.thread_id)
    )
    return {row[0]: row[1] for row in result}
