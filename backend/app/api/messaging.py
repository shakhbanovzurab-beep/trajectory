"""Эндпоинты 1-to-1 чата."""

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.models.direct_thread import DirectThread
from app.models.user import User
from app.schemas.channel import ReactionRequest
from app.schemas.messaging import (
    MessageCreate,
    MessagePublic,
    ThreadOpenRequest,
    ThreadPublic,
)
from app.services import messaging_service
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/api/threads", tags=["messaging"])


def _peer_id(thread: DirectThread, current_id: int) -> int:
    return thread.user_b_id if thread.user_a_id == current_id else thread.user_a_id


async def _peer_summary(session: AsyncSession, user_ids: set[int]) -> dict[int, dict]:
    if not user_ids:
        return {}
    result = await session.execute(
        select(User.id, User.full_name, User.username).where(User.id.in_(user_ids))
    )
    return {row[0]: {"full_name": row[1] or "", "username": row[2]} for row in result}


def _to_public(
    thread: DirectThread, current_id: int, peers: dict[int, dict], unread: dict[int, int]
) -> ThreadPublic:
    peer = _peer_id(thread, current_id)
    info = peers.get(peer, {})
    return ThreadPublic(
        id=thread.id,
        peer_id=peer,
        peer_name=info.get("full_name", ""),
        peer_username=info.get("username"),
        application_id=thread.application_id,
        last_message_at=thread.last_message_at,
        unread_count=unread.get(thread.id, 0),
        created_at=thread.created_at,
    )


@router.get("", response_model=list[ThreadPublic])
async def list_threads(
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> list[ThreadPublic]:
    threads = await messaging_service.list_threads(session, current)
    peers = await _peer_summary(session, {_peer_id(t, current.id) for t in threads})
    unread = await messaging_service.unread_counts(
        session, current, [t.id for t in threads]
    )
    return [_to_public(t, current.id, peers, unread) for t in threads]


@router.post("", response_model=ThreadPublic, status_code=status.HTTP_201_CREATED)
async def open_thread(
    data: ThreadOpenRequest,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> ThreadPublic:
    thread = await messaging_service.ensure_thread(
        session, current, data.peer_id, data.application_id
    )
    peers = await _peer_summary(session, {_peer_id(thread, current.id)})
    return _to_public(thread, current.id, peers, {})


@router.get("/{thread_id}/messages", response_model=list[MessagePublic])
async def list_messages(
    thread_id: int,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> list[MessagePublic]:
    messages = await messaging_service.list_messages(session, current, thread_id)
    await messaging_service.mark_thread_read(session, current, thread_id)
    reactions = await messaging_service.reactions_for_messages(
        session, current.id, [m.id for m in messages]
    )
    out: list[MessagePublic] = []
    for m in messages:
        payload = MessagePublic.model_validate(m)
        payload.reactions = reactions.get(m.id, [])
        out.append(payload)
    return out


@router.post("/messages/{message_id}/react", status_code=status.HTTP_204_NO_CONTENT)
async def react_to_message(
    message_id: int,
    data: ReactionRequest,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> None:
    await messaging_service.react_to_message(session, current, message_id, data.emoji)


@router.post(
    "/{thread_id}/messages",
    response_model=MessagePublic,
    status_code=status.HTTP_201_CREATED,
)
async def send_message(
    thread_id: int,
    data: MessageCreate,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> MessagePublic:
    message = await messaging_service.send_message(
        session, current, thread_id, data.body, data.reply_to_id
    )
    return MessagePublic.model_validate(message)


@router.delete(
    "/messages/{message_id}", status_code=status.HTTP_204_NO_CONTENT
)
async def delete_message(
    message_id: int,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> None:
    await messaging_service.delete_message(session, current, message_id)
