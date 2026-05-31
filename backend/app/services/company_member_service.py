"""Company team membership — owner resolution, invites, login-linking.

All company-scoped data is anchored on the *owner* (the ``CompanyProfile``
owner). ``resolve_owner_id`` maps any member — the admin or an invited HR — to
that anchor so they share one company workspace.
"""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.company_member import CompanyMember
from app.models.company_profile import CompanyProfile
from app.models.user import User
from app.services.auth_service import get_employer_user


def _norm_email(email: str) -> str:
    return email.strip().lower()


async def _owns_company(db: AsyncSession, user_id: str) -> bool:
    row = await db.execute(
        select(CompanyProfile.id).where(CompanyProfile.user_id == user_id)
    )
    return row.scalar_one_or_none() is not None


async def _active_membership(db: AsyncSession, user_id: str) -> CompanyMember | None:
    row = await db.execute(
        select(CompanyMember).where(
            CompanyMember.user_id == user_id,
            CompanyMember.status == "active",
        )
    )
    return row.scalar_one_or_none()


async def resolve_owner_id(db: AsyncSession, user: User) -> str:
    """Return the company-owner id whose workspace ``user`` acts within."""
    if await _owns_company(db, user.id):
        return user.id
    member = await _active_membership(db, user.id)
    return member.owner_id if member else user.id


async def get_owner_id(
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
) -> str:
    """FastAPI dependency: the company-owner id the current employer acts as."""
    return await resolve_owner_id(db, user)


async def is_company_admin(db: AsyncSession, user: User) -> bool:
    """The admin is the company owner (or a solo employer with no team)."""
    owner_id = await resolve_owner_id(db, user)
    return owner_id == user.id


async def assert_admin(db: AsyncSession, user: User) -> str:
    if not await is_company_admin(db, user):
        raise HTTPException(403, "Управлять доступами может только администратор компании")
    return user.id


async def ensure_owner_member(db: AsyncSession, owner: User) -> None:
    """Make sure the company owner has an ``admin`` membership row."""
    row = await db.execute(
        select(CompanyMember).where(
            CompanyMember.owner_id == owner.id, CompanyMember.user_id == owner.id
        )
    )
    if row.scalar_one_or_none() is not None:
        return
    db.add(CompanyMember(
        owner_id=owner.id,
        user_id=owner.id,
        email=_norm_email(owner.email),
        role="admin",
        status="active",
        invited_by=owner.id,
        accepted_at=datetime.now(timezone.utc),
    ))
    await db.flush()


async def list_members(db: AsyncSession, owner_id: str) -> list[CompanyMember]:
    rows = await db.execute(
        select(CompanyMember)
        .where(CompanyMember.owner_id == owner_id)
        .order_by(CompanyMember.created_at.asc())
    )
    return list(rows.scalars().all())


async def _find_member(db: AsyncSession, owner_id: str, email: str) -> CompanyMember | None:
    row = await db.execute(
        select(CompanyMember).where(
            CompanyMember.owner_id == owner_id, CompanyMember.email == email
        )
    )
    return row.scalar_one_or_none()


async def _activate_existing_user(db: AsyncSession, member: CompanyMember, email: str) -> None:
    """If a user already exists for the invited email, link & activate at once."""
    row = await db.execute(select(User).where(User.email == email))
    target = row.scalar_one_or_none()
    if target is None:
        return
    member.user_id = target.id
    member.status = "active"
    member.accepted_at = datetime.now(timezone.utc)
    target.is_employer = True


async def invite_member(
    db: AsyncSession, owner_id: str, inviter_id: str, email: str,
) -> CompanyMember:
    email = _norm_email(email)
    if "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(400, "Укажите корректный email сотрудника")
    if await _find_member(db, owner_id, email):
        raise HTTPException(409, "Этот сотрудник уже приглашён")
    member = CompanyMember(
        owner_id=owner_id, email=email, role="hr", status="invited", invited_by=inviter_id,
    )
    await _activate_existing_user(db, member, email)
    db.add(member)
    await db.flush()
    return member


async def remove_member(db: AsyncSession, owner_id: str, member_id: int) -> None:
    member = await db.get(CompanyMember, member_id)
    if member is None or member.owner_id != owner_id:
        raise HTTPException(404, "Сотрудник не найден")
    if member.role == "admin":
        raise HTTPException(400, "Нельзя удалить администратора компании")
    await db.delete(member)


async def link_pending_invites(db: AsyncSession, user: User) -> None:
    """On login, attach any invitations addressed to this user's email."""
    rows = await db.execute(
        select(CompanyMember).where(
            CompanyMember.email == _norm_email(user.email),
            CompanyMember.user_id.is_(None),
        )
    )
    members = list(rows.scalars().all())
    if not members:
        return
    now = datetime.now(timezone.utc)
    for member in members:
        member.user_id = user.id
        member.status = "active"
        member.accepted_at = now
    user.is_employer = True
