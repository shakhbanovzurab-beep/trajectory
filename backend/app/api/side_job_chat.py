"""Side-job chat endpoint — returns the underlying channel slug to drive the existing chat UI."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.services import side_job_chat_service, side_job_service as job_svc
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/side-jobs", tags=["side-job-chat"])


@router.get("/{job_id}/chat")
async def get_chat(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, object]:
    job = await job_svc.get_job_or_404(db, job_id)
    invited = await job_svc.has_active_invite(db, job_id, user.id)
    assignee = await job_svc.is_assignee(db, job_id, user.id)
    job_svc.assert_participant(
        job, user.id, getattr(user, "is_admin", False), invited=invited, assignee=assignee,
    )
    channel, link = await side_job_chat_service.get_or_create(db, job)
    if job.status in ("DISPUTED", "ARBITRATION") and link.admin_added_at is None:
        link.admin_added_at = datetime.now(timezone.utc)
    await db.commit()
    return {
        "channel_id": channel.id,
        "channel_slug": channel.slug,
        "channel_name": channel.name,
        "admin_added_at": link.admin_added_at.isoformat() if link.admin_added_at else None,
    }
