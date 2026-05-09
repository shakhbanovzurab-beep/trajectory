"""Direct chat between student and company once internship agreement is active."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.internship import InternshipMessage
from app.models.user import User
from app.services.auth_service import get_current_user
from app.services.internships import agreement_service as ag_svc

router = APIRouter(prefix="/internships/agreements", tags=["internships"])

_CHAT_OPEN_STATUSES = {"active", "completed"}


class MessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)
    id: int
    agreement_id: str
    author_id: str
    body: str
    created_at: datetime
    read_at: datetime | None


class MessageCreate(BaseModel):
    body: str = Field(..., min_length=1, max_length=4000)


@router.get("/{agreement_id}/messages", response_model=list[MessageOut])
async def list_messages(
    agreement_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[MessageOut]:
    ag = await ag_svc.get_or_404(db, agreement_id)
    ag_svc.assert_visibility(ag, user)
    if ag.status not in _CHAT_OPEN_STATUSES:
        return []
    rows = await db.execute(
        select(InternshipMessage).where(
            InternshipMessage.agreement_id == agreement_id,
        ).order_by(InternshipMessage.created_at.asc())
    )
    items = list(rows.scalars())
    await _mark_read(db, agreement_id=agreement_id, viewer_id=user.id)
    await db.commit()
    return [MessageOut.model_validate(m) for m in items]


@router.post(
    "/{agreement_id}/messages", response_model=MessageOut, status_code=201,
)
async def post_message(
    agreement_id: str,
    body: MessageCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> MessageOut:
    ag = await ag_svc.get_or_404(db, agreement_id)
    ag_svc.assert_visibility(ag, user)
    if ag.status not in _CHAT_OPEN_STATUSES:
        raise HTTPException(409, "Чат доступен только после подписания соглашения")
    msg = InternshipMessage(
        agreement_id=agreement_id,
        author_id=user.id,
        body=body.body.strip(),
    )
    db.add(msg)
    await db.commit()
    await db.refresh(msg)
    return MessageOut.model_validate(msg)


async def _mark_read(
    db: AsyncSession, *, agreement_id: str, viewer_id: str,
) -> None:
    now = datetime.now(timezone.utc)
    await db.execute(
        update(InternshipMessage)
        .where(
            InternshipMessage.agreement_id == agreement_id,
            InternshipMessage.author_id != viewer_id,
            InternshipMessage.read_at.is_(None),
        )
        .values(read_at=now)
    )
