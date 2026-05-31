"""Company team management — admin invites/removes HR colleagues."""

from __future__ import annotations

from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from fastapi import APIRouter, Depends

from app.database import get_db
from app.models.company_member import CompanyMember
from app.models.user import User
from app.services import company_member_service as members_svc
from app.services.auth_service import get_employer_user

router = APIRouter(prefix="/employer/members", tags=["employer-members"])


class MemberSchema(BaseModel):
    id: int
    user_id: str | None
    name: str | None
    email: str
    role: str
    status: str


class InviteBody(BaseModel):
    email: str = Field(min_length=3, max_length=320)


class TeamContext(BaseModel):
    is_admin: bool
    owner_id: str


async def _names_by_id(db: AsyncSession, members: list[CompanyMember]) -> dict[str, str]:
    ids = {m.user_id for m in members if m.user_id}
    if not ids:
        return {}
    rows = await db.execute(select(User.id, User.name).where(User.id.in_(ids)))
    return {uid: name for uid, name in rows.fetchall()}


def _to_schema(member: CompanyMember, names: dict[str, str]) -> MemberSchema:
    return MemberSchema(
        id=member.id,
        user_id=member.user_id,
        name=names.get(member.user_id) if member.user_id else None,
        email=member.email,
        role=member.role,
        status=member.status,
    )


@router.get("/context", response_model=TeamContext)
async def get_team_context(
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
) -> TeamContext:
    owner_id = await members_svc.resolve_owner_id(db, user)
    return TeamContext(is_admin=owner_id == user.id, owner_id=owner_id)


@router.get("", response_model=list[MemberSchema])
async def list_team(
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
) -> list[MemberSchema]:
    owner_id = await members_svc.resolve_owner_id(db, user)
    if owner_id == user.id:
        await members_svc.ensure_owner_member(db, user)
        await db.commit()
    members = await members_svc.list_members(db, owner_id)
    names = await _names_by_id(db, members)
    return [_to_schema(m, names) for m in members]


@router.post("", response_model=MemberSchema)
async def invite_team_member(
    body: InviteBody,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
) -> MemberSchema:
    owner_id = await members_svc.assert_admin(db, user)
    await members_svc.ensure_owner_member(db, user)
    member = await members_svc.invite_member(db, owner_id, user.id, body.email)
    await db.commit()
    await db.refresh(member)
    names = await _names_by_id(db, [member])
    return _to_schema(member, names)


@router.delete("/{member_id}")
async def remove_team_member(
    member_id: int,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, bool]:
    owner_id = await members_svc.assert_admin(db, user)
    await members_svc.remove_member(db, owner_id, member_id)
    await db.commit()
    return {"ok": True}
