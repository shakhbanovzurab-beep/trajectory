"""Kanban cards CRUD, reorder, files, comments and log for a side-job."""

from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.services import side_job_card_service as card_svc
from app.services import side_job_service as job_svc
from app.services import side_job_state as state
from app.services.auth_service import get_current_user
from app.schemas.side_job_card import (
    CardCreate, CardUpdate, CardOut, CardReorder,
    FileCreate, FileOut, CommentCreate, CommentOut, LogEntry,
)


async def _apply_primary_drag(db: AsyncSession, job, card, user: User, target_column: str) -> None:
    """When student drags the primary card, drive job FSM accordingly."""
    if not card.is_primary:
        return
    is_owner = user.id == job.assigned_student_id or user.id == card.assignee_id
    if not is_owner:
        raise HTTPException(403, "Главную карточку перемещает только исполнитель")
    if state.is_overdue(job):
        raise HTTPException(409, "Подработка просрочена — требуется решение работодателя")
    if target_column == "done":
        if job.status == "IN_PROGRESS":
            await job_svc.transition(db, job, "SUBMITTED")
        if not state.is_intellectual(job) and job.status == "SUBMITTED":
            await job_svc.transition(db, job, "REVIEW")
        return
    if target_column in ("todo", "in_progress"):
        if job.status == "REVISION":
            await job_svc.transition(db, job, "IN_PROGRESS")
        elif job.status in ("SUBMITTED", "REVIEW"):
            raise HTTPException(409, "Работа уже сдана — дождитесь решения работодателя")

router = APIRouter(prefix="/side-jobs/{job_id}/cards", tags=["side-job-cards"])


@router.get("", response_model=list[CardOut])
async def list_cards(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[object]:
    job = await job_svc.get_job_or_404(db, job_id)
    await job_svc.assert_access(db, job, user)
    return await card_svc.list_cards(db, job_id)


@router.post("", response_model=CardOut, status_code=201)
async def create_card(
    job_id: str,
    body: CardCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> object:
    job = await job_svc.get_job_or_404(db, job_id)
    await job_svc.assert_access(db, job, user)
    card = await card_svc.create_card(db, job_id, user.id, body)
    await db.commit()
    await db.refresh(card)
    return card


@router.patch("/{card_id}", response_model=CardOut)
async def update_card(
    job_id: str,
    card_id: int,
    body: CardUpdate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> object:
    job = await job_svc.get_job_or_404(db, job_id)
    await job_svc.assert_access(db, job, user)
    card = await card_svc.get_card_or_404(db, card_id, job_id)
    await card_svc.update_card(db, card, user.id, body)
    await db.commit()
    await db.refresh(card)
    return card


@router.delete("/{card_id}", status_code=204)
async def delete_card(
    job_id: str,
    card_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> None:
    job = await job_svc.get_job_or_404(db, job_id)
    await job_svc.assert_access(db, job, user)
    card = await card_svc.get_card_or_404(db, card_id, job_id)
    await card_svc.delete_card(db, card)
    await db.commit()


@router.post("/reorder", response_model=CardOut)
async def reorder_card(
    job_id: str,
    body: CardReorder,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> object:
    job = await job_svc.get_job_or_404(db, job_id)
    await job_svc.assert_access(db, job, user)
    card_for_check = await card_svc.get_card_or_404(db, body.card_id, job_id)
    await _apply_primary_drag(db, job, card_for_check, user, body.column_name)
    card = await card_svc.reorder_card(db, job_id, user.id, body)
    await db.commit()
    await db.refresh(card)
    return card


@router.post("/{card_id}/files", response_model=FileOut, status_code=201)
async def add_file(
    job_id: str,
    card_id: int,
    body: FileCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> object:
    job = await job_svc.get_job_or_404(db, job_id)
    await job_svc.assert_access(db, job, user)
    card = await card_svc.get_card_or_404(db, card_id, job_id)
    f = await card_svc.add_file(db, card, user.id, body.url, body.name)
    await db.commit()
    await db.refresh(f)
    return f


@router.get("/{card_id}/files", response_model=list[FileOut])
async def list_files(
    job_id: str,
    card_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[object]:
    job = await job_svc.get_job_or_404(db, job_id)
    await job_svc.assert_access(db, job, user)
    return await card_svc.get_card_files(db, card_id)


@router.post("/{card_id}/comments", response_model=CommentOut, status_code=201)
async def add_comment(
    job_id: str,
    card_id: int,
    body: CommentCreate,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> object:
    job = await job_svc.get_job_or_404(db, job_id)
    await job_svc.assert_access(db, job, user)
    card = await card_svc.get_card_or_404(db, card_id, job_id)
    c = await card_svc.add_comment(db, card, user.id, body.text)
    await db.commit()
    await db.refresh(c)
    return c


@router.get("/{card_id}/comments", response_model=list[CommentOut])
async def list_comments(
    job_id: str,
    card_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[object]:
    job = await job_svc.get_job_or_404(db, job_id)
    await job_svc.assert_access(db, job, user)
    return await card_svc.get_card_comments(db, card_id)


@router.get("/{card_id}/log", response_model=list[LogEntry])
async def get_log(
    job_id: str,
    card_id: int,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[object]:
    job = await job_svc.get_job_or_404(db, job_id)
    await job_svc.assert_access(db, job, user)
    return await card_svc.get_card_log(db, card_id)
