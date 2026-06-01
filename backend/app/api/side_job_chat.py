"""Private side-job chat — confidential 1:1 messages with file attachments."""

from __future__ import annotations

import uuid
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from pydantic import BaseModel, Field
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.side_job import SideJob
from app.models.user import User
from app.services import (
    s3_service,
    side_job_chat_service as chat_svc,
    side_job_events,
    side_job_service as job_svc,
)
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/side-jobs", tags=["side-job-chat"])

_MAX_BYTES = 25 * 1024 * 1024  # 25 MB per file


async def _notify_chat(db: AsyncSession, job: SideJob, sender: User, preview: str) -> None:
    """Notify the other participant(s) about a new chat message."""
    targets = [uid for uid in side_job_events.participants(job) if uid != sender.id]
    if not targets:
        return
    await side_job_events.emit(
        db, job=job, kind="chat_message", user_ids=targets,
        title=f"Новое сообщение · {job.title[:50]}",
        body=f"{sender.name}: {preview[:80]}" if preview else sender.name,
    )


class _SendBody(BaseModel):
    text: str = Field(min_length=1, max_length=5000)


def _file_key(job_id: str, user_id: str, filename: str) -> str:
    safe = quote(filename, safe=".-_")
    return f"side-jobs/{job_id[:8]}/chat/{user_id[:8]}/{uuid.uuid4()}/{safe}"


def _is_admin_present(job: SideJob) -> bool:
    return job.status in ("DISPUTED", "ARBITRATION")


async def _require_participant(db: AsyncSession, job_id: str, user: User) -> SideJob:
    job = await job_svc.get_job_or_404(db, job_id)
    await job_svc.assert_access(db, job, user)
    return job


@router.get("/{job_id}/chat")
async def get_chat_meta(
    job_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, object]:
    job = await _require_participant(db, job_id, user)
    return {"job_id": job.id, "title": job.title, "admin_present": _is_admin_present(job)}


@router.get("/{job_id}/chat/messages")
async def list_chat_messages(
    job_id: str,
    after_id: int = Query(0, ge=0),
    limit: int = Query(50, ge=1, le=100),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> list[dict[str, object]]:
    await _require_participant(db, job_id, user)
    messages = await chat_svc.list_messages(db, job_id, after_id=after_id, limit=limit)
    return await chat_svc.serialize(db, messages)


@router.post("/{job_id}/chat/messages")
async def send_chat_message(
    job_id: str,
    data: _SendBody,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, object]:
    job = await _require_participant(db, job_id, user)
    text = data.text.strip()
    if not text:
        raise HTTPException(400, "Пустое сообщение")
    msg = await chat_svc.add_message(db, job_id=job_id, sender_id=user.id, text=text)
    await _notify_chat(db, job, user, text)
    await db.commit()
    return await chat_svc.serialize_one(db, msg)


@router.post("/{job_id}/chat/messages/upload")
async def upload_chat_file(
    job_id: str,
    file: UploadFile = File(...),
    text: str | None = Form(None),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, object]:
    job = await _require_participant(db, job_id, user)
    content = await file.read()
    if len(content) == 0:
        raise HTTPException(400, "Пустой файл")
    if len(content) > _MAX_BYTES:
        raise HTTPException(413, "Файл больше 25 МБ — разделите на части")
    filename = file.filename or "file"
    mime = file.content_type or "application/octet-stream"
    s3_key = _file_key(job_id, user.id, filename)
    s3_service.upload_bytes(content, s3_key, mime)
    msg = await chat_svc.add_message(
        db,
        job_id=job_id,
        sender_id=user.id,
        text=(text or "").strip() or None,
        file_url=s3_key,
        file_name=filename,
        file_size=len(content),
        file_content_type=mime,
    )
    await _notify_chat(db, job, user, (text or "").strip() or f"📎 {filename}")
    await db.commit()
    return await chat_svc.serialize_one(db, msg)
