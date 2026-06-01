"""Persistent in-app notification inbox (separate from the computed /notifications feed)."""

from __future__ import annotations

from fastapi import APIRouter, Depends, Query
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.schemas.side_job import NotificationOut, SideJobNotifSummary
from app.services import notification_service
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/inbox", tags=["inbox"])


@router.get("", response_model=list[NotificationOut])
async def list_inbox(
    only_unread: bool = Query(False),
    limit: int = Query(50, ge=1, le=200),
    offset: int = Query(0, ge=0),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[object]:
    return await notification_service.list_inbox(
        db, user.id, only_unread=only_unread, limit=limit, offset=offset
    )


@router.get("/unread-count", response_model=dict)
async def unread_count(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, int]:
    return {"count": await notification_service.unread_count(db, user.id)}


@router.get("/side-jobs/unread-count", response_model=dict)
async def side_jobs_unread_count(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, int]:
    return {"count": await notification_service.unread_count_side_jobs(db, user.id)}


@router.post("/side-jobs/read", response_model=dict)
async def side_jobs_mark_read(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, int]:
    n = await notification_service.mark_read_side_jobs(db, user.id)
    await db.commit()
    return {"marked": n}


@router.get("/side-jobs/summary", response_model=SideJobNotifSummary)
async def side_jobs_summary(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict:
    return await notification_service.side_job_summary(db, user.id)


@router.post("/side-jobs/{job_id}/read", response_model=dict)
async def side_job_mark_read(
    job_id: str,
    tab: str | None = Query(None),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, int]:
    n = await notification_service.mark_read_side_job(db, user.id, job_id, tab=tab)
    await db.commit()
    return {"marked": n}


@router.post("/{notif_id}/read", response_model=NotificationOut)
async def mark_read(
    notif_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> object:
    note = await notification_service.mark_read(db, user.id, notif_id)
    await db.commit()
    await db.refresh(note)
    return note


@router.post("/read-all", response_model=dict)
async def mark_all_read(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, int]:
    n = await notification_service.mark_all_read(db, user.id)
    await db.commit()
    return {"marked": n}
