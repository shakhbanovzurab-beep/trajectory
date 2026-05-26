"""DM relations: per-user blocks, per-chat mutes, public profile lookup."""

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select, delete, or_, and_
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db, async_session
from app.models.user import User
from app.models.direct_message import DirectConversationMute, UserBlock
from app.services.auth_service import get_current_user


router = APIRouter(prefix="/dm", tags=["direct-messages"])


# ---------- helpers (re-used by direct_messages.py) ----------


async def _is_blocked(db: AsyncSession, blocker_id: str, blocked_id: str) -> bool:
    r = await db.execute(
        select(UserBlock.id).where(
            UserBlock.blocker_id == blocker_id,
            UserBlock.blocked_id == blocked_id,
        ).limit(1)
    )
    return r.scalar() is not None


async def _block_state(db: AsyncSession, me: str, other: str) -> tuple[bool, bool]:
    """Return (i_blocked_them, they_blocked_me)."""
    r = await db.execute(
        select(UserBlock.blocker_id, UserBlock.blocked_id).where(
            or_(
                and_(UserBlock.blocker_id == me, UserBlock.blocked_id == other),
                and_(UserBlock.blocker_id == other, UserBlock.blocked_id == me),
            )
        )
    )
    i_blocked = False
    they_blocked = False
    for blocker, blocked in r.fetchall():
        if blocker == me and blocked == other:
            i_blocked = True
        elif blocker == other and blocked == me:
            they_blocked = True
    return i_blocked, they_blocked


async def fetch_block_sets(
    db: AsyncSession, user_id: str, other_ids: list[str],
) -> tuple[set[str], set[str]]:
    """Return (i_blocked, blocked_me) sets for batch query."""
    r = await db.execute(
        select(UserBlock.blocker_id, UserBlock.blocked_id).where(
            or_(
                and_(UserBlock.blocker_id == user_id, UserBlock.blocked_id.in_(other_ids)),
                and_(UserBlock.blocked_id == user_id, UserBlock.blocker_id.in_(other_ids)),
            )
        )
    )
    i_blocked: set[str] = set()
    blocked_me: set[str] = set()
    for blocker, blocked in r.fetchall():
        if blocker == user_id:
            i_blocked.add(blocked)
        else:
            blocked_me.add(blocker)
    return i_blocked, blocked_me


async def ensure_can_dm(db: AsyncSession, me: str, other: str) -> None:
    """Raise 403 if either user has blocked the other."""
    i_blocked, they_blocked = await _block_state(db, me, other)
    if i_blocked:
        raise HTTPException(status_code=403, detail="Вы заблокировали пользователя")
    if they_blocked:
        raise HTTPException(status_code=403, detail="Вы заблокированы пользователем")


async def is_muted(db: AsyncSession, user_id: str, other_id: str) -> bool:
    r = await db.execute(
        select(DirectConversationMute.id).where(
            DirectConversationMute.user_id == user_id,
            DirectConversationMute.other_user_id == other_id,
        ).limit(1)
    )
    return r.scalar() is not None


async def should_push_dm(receiver_id: str, sender_id: str) -> bool:
    """Skip push if receiver muted this chat or blocking is in effect."""
    async with async_session() as db:
        if await is_muted(db, receiver_id, sender_id):
            return False
        if await _is_blocked(db, receiver_id, sender_id):
            return False
        if await _is_blocked(db, sender_id, receiver_id):
            return False
    return True


# ---------- endpoints ----------


@router.post("/block/{user_id}")
async def block_user(
    user_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Block another user. Blocked users cannot DM you or view your public info."""
    if user_id == user.id:
        raise HTTPException(status_code=400, detail="Нельзя заблокировать себя")
    target = (await db.execute(select(User.id).where(User.id == user_id))).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="Пользователь не найден")
    exists = (
        await db.execute(
            select(UserBlock.id).where(
                UserBlock.blocker_id == user.id, UserBlock.blocked_id == user_id,
            )
        )
    ).scalar_one_or_none()
    if not exists:
        db.add(UserBlock(blocker_id=user.id, blocked_id=user_id))
        await db.commit()
    return {"ok": True}


@router.delete("/block/{user_id}")
async def unblock_user(
    user_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await db.execute(
        delete(UserBlock).where(
            UserBlock.blocker_id == user.id, UserBlock.blocked_id == user_id,
        )
    )
    await db.commit()
    return {"ok": True}


@router.post("/mute/{user_id}")
async def mute_conversation(
    user_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Mute push + unread badge for a specific DM conversation."""
    if user_id == user.id:
        raise HTTPException(status_code=400, detail="Нельзя замьютить себя")
    exists = (
        await db.execute(
            select(DirectConversationMute.id).where(
                DirectConversationMute.user_id == user.id,
                DirectConversationMute.other_user_id == user_id,
            )
        )
    ).scalar_one_or_none()
    if not exists:
        db.add(DirectConversationMute(user_id=user.id, other_user_id=user_id))
        await db.commit()
    return {"ok": True}


@router.delete("/mute/{user_id}")
async def unmute_conversation(
    user_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await db.execute(
        delete(DirectConversationMute).where(
            DirectConversationMute.user_id == user.id,
            DirectConversationMute.other_user_id == user_id,
        )
    )
    await db.commit()
    return {"ok": True}


@router.get("/users/{user_id}/public")
async def get_public_user_info(
    user_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    """Lightweight public profile for the DM 'Information' modal."""
    if user_id != user.id:
        i_blocked, they_blocked = await _block_state(db, user.id, user_id)
        if i_blocked or they_blocked:
            raise HTTPException(status_code=403, detail="Профиль недоступен")
    target = (await db.execute(select(User).where(User.id == user_id))).scalar_one_or_none()
    if not target:
        raise HTTPException(status_code=404, detail="Пользователь не найден")
    role = "employer" if target.is_employer else ("admin" if target.is_admin else "student")
    return {
        "id": target.id,
        "name": target.name,
        "avatar_url": target.avatar_url,
        "job_title": target.job_title,
        "location": target.location,
        "username": target.username,
        "role": role,
        "github": target.github,
        "linkedin": target.linkedin,
        "university": target.university,
        "course": target.course,
        "onboarding": target.onboarding,
    }
