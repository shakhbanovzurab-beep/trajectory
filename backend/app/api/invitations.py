import asyncio
import logging

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import func, or_, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.models.vacancy import Vacancy
from app.models.company_profile import CompanyProfile
from app.models.interview_invitation import InterviewInvitation, Message
from app.services.auth_service import get_current_user

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/invitations", tags=["invitations"])


@router.get("")
async def get_my_invitations(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    query = (
        select(InterviewInvitation)
        .where(InterviewInvitation.candidate_id == user.id)
        .order_by(InterviewInvitation.created_at.desc())
    )
    result = await db.execute(query)
    invitations = result.scalars().all()

    items = []
    for inv in invitations:
        vacancy_r = await db.execute(select(Vacancy.title, Vacancy.company).where(Vacancy.id == inv.vacancy_id))
        vacancy_row = vacancy_r.first()
        employer_r = await db.execute(select(User.name).where(User.id == inv.employer_id))
        company_r = await db.execute(
            select(CompanyProfile.company_name, CompanyProfile.logo_url).where(
                CompanyProfile.user_id == inv.employer_id
            )
        )
        company_row = company_r.first()

        items.append(
            {
                "id": inv.id,
                "vacancy_id": inv.vacancy_id,
                "vacancy_title": vacancy_row[0] if vacancy_row else None,
                "vacancy_company": vacancy_row[1] if vacancy_row else None,
                "employer_name": employer_r.scalar_one_or_none(),
                "company_name": company_row[0] if company_row else None,
                "company_logo": company_row[1] if company_row else None,
                "message": inv.message,
                "status": inv.status,
                "initiated_by": getattr(inv, "initiated_by", "employer"),
                "meeting_room_id": getattr(inv, "meeting_room_id", None),
                "scheduled_at": inv.scheduled_at.isoformat() if getattr(inv, "scheduled_at", None) else None,
                "scheduled_end": inv.scheduled_end.isoformat() if getattr(inv, "scheduled_end", None) else None,
                "created_at": inv.created_at.isoformat() if inv.created_at else None,
            }
        )
    return items


@router.get("/unread-count")
async def get_unread_count(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    participant = or_(
        InterviewInvitation.candidate_id == user.id,
        InterviewInvitation.employer_id == user.id,
    )
    pending_q = select(func.count(InterviewInvitation.id)).where(
        participant, InterviewInvitation.status == "pending"
    )
    messages_q = (
        select(func.count(Message.id))
        .join(InterviewInvitation, Message.invitation_id == InterviewInvitation.id)
        .where(participant, Message.sender_id != user.id, Message.is_read.is_(False))
    )
    pending = (await db.execute(pending_q)).scalar_one() or 0
    new_messages = (await db.execute(messages_q)).scalar_one() or 0
    return {"pending": int(pending), "new_messages": int(new_messages)}


@router.put("/{invitation_id}/accept")
async def accept_invitation(
    invitation_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(InterviewInvitation).where(
            InterviewInvitation.id == invitation_id,
            InterviewInvitation.candidate_id == user.id,
        )
    )
    invitation = result.scalar_one_or_none()
    if not invitation:
        raise HTTPException(status_code=404, detail="Invitation not found")
    if invitation.status != "pending":
        raise HTTPException(status_code=400, detail="Invitation already processed")

    from app.services import event_tracking_service as _evt
    from app.api.ws import notify_invitation_update
    from app.services.outcome_capture_service import record_outcome
    invitation.status = "accepted"
    await db.commit()
    asyncio.create_task(_evt.track("apply", user_id=user.id, event_data={"invitation_id": invitation_id}))
    # Outcome capture (Phase 1)
    await record_outcome(db, user.id, invitation.vacancy_id, "invited", "employer")
    await db.commit()
    await notify_invitation_update(invitation.id, "accepted", invitation.employer_id, invitation.candidate_id)
    return {"status": "accepted"}


@router.put("/{invitation_id}/decline")
async def decline_invitation(
    invitation_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(InterviewInvitation).where(
            InterviewInvitation.id == invitation_id,
            InterviewInvitation.candidate_id == user.id,
        )
    )
    invitation = result.scalar_one_or_none()
    if not invitation:
        raise HTTPException(status_code=404, detail="Invitation not found")
    if invitation.status != "pending":
        raise HTTPException(status_code=400, detail="Invitation already processed")

    invitation.status = "declined"
    await db.commit()
    from app.api.ws import notify_invitation_update
    from app.services.outcome_capture_service import record_outcome
    # Outcome capture (Phase 1)
    await record_outcome(db, user.id, invitation.vacancy_id, "withdrawn_by_candidate", "student")
    await db.commit()
    await notify_invitation_update(invitation.id, "declined", invitation.employer_id, invitation.candidate_id)
    return {"status": "declined"}


@router.delete("/{invitation_id}")
async def delete_invitation(
    invitation_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(InterviewInvitation).where(
            InterviewInvitation.id == invitation_id,
            InterviewInvitation.candidate_id == user.id,
        )
    )
    invitation = result.scalar_one_or_none()
    if not invitation:
        raise HTTPException(status_code=404, detail="Invitation not found")

    await db.delete(invitation)
    await db.commit()
    return {"ok": True}


@router.get("/{invitation_id}/messages")
async def get_messages(
    invitation_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    inv = await db.execute(
        select(InterviewInvitation).where(
            InterviewInvitation.id == invitation_id,
            InterviewInvitation.candidate_id == user.id,
        )
    )
    if not inv.scalar_one_or_none():
        raise HTTPException(status_code=404, detail="Invitation not found")

    result = await db.execute(
        select(Message).where(Message.invitation_id == invitation_id).order_by(Message.created_at.asc())
    )
    messages = result.scalars().all()

    for msg in messages:
        if msg.sender_id != user.id and not msg.is_read:
            msg.is_read = True
    await db.commit()

    items = []
    for msg in messages:
        sender = await db.execute(select(User.name).where(User.id == msg.sender_id))
        items.append(
            {
                "id": msg.id,
                "sender_id": msg.sender_id,
                "sender_name": sender.scalar_one_or_none(),
                "text": msg.text,
                "is_read": msg.is_read,
                "is_mine": msg.sender_id == user.id,
                "created_at": msg.created_at.isoformat() if msg.created_at else None,
            }
        )
    return items


@router.post("/{invitation_id}/messages")
async def send_message(
    invitation_id: int,
    data: dict,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    inv_r = await db.execute(
        select(InterviewInvitation).where(
            InterviewInvitation.id == invitation_id,
            InterviewInvitation.candidate_id == user.id,
        )
    )
    invitation = inv_r.scalar_one_or_none()
    if not invitation:
        raise HTTPException(status_code=404, detail="Invitation not found")
    if invitation.status not in ("accepted", "pending"):
        raise HTTPException(status_code=400, detail="Cannot message on declined invitation")

    text = (data.get("text") or "").strip()
    if not text:
        raise HTTPException(status_code=400, detail="Message text required")

    msg = Message(invitation_id=invitation_id, sender_id=user.id, text=text)
    db.add(msg)
    await db.commit()
    await db.refresh(msg)

    # Push via WebSocket to employer
    from app.api.ws import manager

    await manager.send_to_user(
        invitation.employer_id,
        {
            "type": "new_message",
            "invitation_id": invitation_id,
            "message": {
                "id": msg.id,
                "sender_id": user.id,
                "sender_name": user.name,
                "text": msg.text,
                "is_read": False,
                "is_mine": False,
                "created_at": msg.created_at.isoformat() if msg.created_at else None,
            },
        },
    )

    return {
        "id": msg.id,
        "sender_id": msg.sender_id,
        "sender_name": user.name,
        "text": msg.text,
        "is_mine": True,
        "created_at": msg.created_at.isoformat() if msg.created_at else None,
    }
