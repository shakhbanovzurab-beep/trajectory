"""Эндпоинты каналов коммьюнити."""

from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.models.channel_message import ChannelMessage
from app.models.user import User
from app.schemas.channel import (
    ChannelBanCreate,
    ChannelBanPublic,
    ChannelMemberPublic,
    ChannelMessageCreate,
    ChannelMessagePublic,
    ChannelPublic,
    MarkReadRequest,
    ReactionRequest,
)
from app.services import channel_ban_service, channel_service
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/api/channels", tags=["channels"])


async def _sender_summary(session: AsyncSession, user_ids: set[int]) -> dict[int, dict]:
    if not user_ids:
        return {}
    result = await session.execute(
        select(User.id, User.full_name, User.username, User.role).where(
            User.id.in_(user_ids)
        )
    )
    return {
        row[0]: {
            "full_name": row[1] or "",
            "username": row[2],
            "role": row[3].value,
        }
        for row in result
    }


def _msg_to_public(
    msg: ChannelMessage, senders: dict[int, dict], reactions: dict
) -> ChannelMessagePublic:
    payload = ChannelMessagePublic.model_validate(msg)
    sender = senders.get(msg.sender_id, {})
    payload.sender_name = sender.get("full_name", "")
    payload.sender_username = sender.get("username")
    payload.sender_role = sender.get("role", "student")
    payload.mentions = list(msg.mentions or [])
    payload.reactions = reactions.get(msg.id, [])
    return payload


_PREVIEW_TAGS: dict[str, str] = {
    "__VACANCY__": "💼 Вакансия",
    "__POLL__": "📊 Опрос",
    "__LOCATION__": "📍 Местоположение",
    "__BROADCAST__": "📅 Трансляция",
    "__FILE__": "📎 Файл",
}


def _format_preview(body: str | None) -> str:
    if not body:
        return ""
    for tag, label in _PREVIEW_TAGS.items():
        if body.startswith(tag):
            return label
    return body[:80]


@router.get("", response_model=list[ChannelPublic])
async def list_channels(
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> list[ChannelPublic]:
    channels = await channel_service.list_for_user(session, current)
    unread = await channel_service.unread_counts(session, current, channels)
    muted = await channel_service.muted_set(session, current, channels)
    last = await channel_service.last_messages(session, channels)
    members = await channel_service.members_counts(session, channels)
    out: list[ChannelPublic] = []
    for ch in channels:
        public = ChannelPublic.model_validate(ch)
        public.unread_count = unread.get(ch.id, 0)
        public.muted = ch.id in muted
        public.members_count = members.get(ch.id, 0)
        last_msg = last.get(ch.id)
        if last_msg is not None:
            public.last_message_preview = _format_preview(last_msg.body)
            public.last_message_at = last_msg.created_at
        out.append(public)
    return out


@router.get("/{slug}", response_model=ChannelPublic)
async def channel_detail(
    slug: str,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> ChannelPublic:
    channel = await channel_service.get_or_404(session, current, slug)
    members = await channel_service.members_counts(session, [channel])
    public = ChannelPublic.model_validate(channel)
    public.members_count = members.get(channel.id, 0)
    return public


@router.get("/{slug}/messages", response_model=list[ChannelMessagePublic])
async def list_messages(
    slug: str,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> list[ChannelMessagePublic]:
    messages = await channel_service.list_messages(session, current, slug)
    senders = await _sender_summary(session, {m.sender_id for m in messages})
    reactions = await channel_service.reactions_for_messages(
        session, current.id, [m.id for m in messages]
    )
    return [_msg_to_public(m, senders, reactions) for m in messages]


@router.post(
    "/{slug}/messages",
    response_model=ChannelMessagePublic,
    status_code=status.HTTP_201_CREATED,
)
async def send_message(
    slug: str,
    data: ChannelMessageCreate,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> ChannelMessagePublic:
    message = await channel_service.send_message(
        session, current, slug, data.body, data.reply_to_id
    )
    senders = await _sender_summary(session, {message.sender_id})
    return _msg_to_public(message, senders, {})


@router.post("/messages/{message_id}/react", status_code=status.HTTP_204_NO_CONTENT)
async def react(
    message_id: int,
    data: ReactionRequest,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> None:
    await channel_service.react(session, current, message_id, data.emoji)


@router.delete(
    "/messages/{message_id}", status_code=status.HTTP_204_NO_CONTENT
)
async def delete_message(
    message_id: int,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> None:
    await channel_service.delete_message(session, current, message_id)


@router.get("/{slug}/members", response_model=list[ChannelMemberPublic])
async def list_members(
    slug: str,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> list[ChannelMemberPublic]:
    members = await channel_service.list_members(session, current, slug)
    return [
        ChannelMemberPublic(
            id=m.id,
            full_name=m.full_name or "",
            username=m.username,
            role=m.role.value,
        )
        for m in members
    ]


@router.post("/{slug}/read", status_code=status.HTTP_204_NO_CONTENT)
async def mark_read(
    slug: str,
    data: MarkReadRequest,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> None:
    await channel_service.mark_read(session, current, slug, data.last_read_message_id)


@router.post("/{slug}/mute")
async def toggle_mute(
    slug: str,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> dict:
    muted = await channel_service.toggle_mute(session, current, slug)
    return {"muted": muted}


@router.get("/{slug}/bans", response_model=list[ChannelBanPublic])
async def list_bans(
    slug: str,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> list[ChannelBanPublic]:
    bans = await channel_ban_service.list_bans(session, current, slug)
    return [ChannelBanPublic.model_validate(b) for b in bans]


@router.post(
    "/{slug}/bans",
    response_model=ChannelBanPublic,
    status_code=status.HTTP_201_CREATED,
)
async def create_ban(
    slug: str,
    data: ChannelBanCreate,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> ChannelBanPublic:
    ban = await channel_ban_service.ban_user(
        session, current, slug, data.user_id, data.reason
    )
    return ChannelBanPublic.model_validate(ban)


@router.delete(
    "/{slug}/bans/{user_id}", status_code=status.HTTP_204_NO_CONTENT
)
async def delete_ban(
    slug: str,
    user_id: int,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> None:
    await channel_ban_service.unban_user(session, current, slug, user_id)
