"""S3 uploads for side-job submissions — accept multipart, store in bucket, return s3_key."""

from __future__ import annotations

import hashlib
import logging
import uuid
from urllib.parse import quote

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.services import s3_service, side_job_service as job_svc
from app.services.auth_service import get_current_user

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/side-jobs", tags=["side-job-uploads"])

_MAX_BYTES = 25 * 1024 * 1024  # 25 MB per file


def _build_key(job_id: str, user_id: str, filename: str) -> str:
    safe = quote(filename, safe=".-_")
    file_id = str(uuid.uuid4())
    return f"side-jobs/{job_id[:8]}/{user_id[:8]}/{file_id}/{safe}"


@router.post("/{job_id}/uploads")
async def upload_attachment(
    job_id: str,
    file: UploadFile = File(...),
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
) -> dict[str, object]:
    job = await job_svc.get_job_or_404(db, job_id)
    invited = await job_svc.has_active_invite(db, job_id, user.id)
    assignee = await job_svc.is_assignee(db, job_id, user.id)
    job_svc.assert_participant(
        job, user.id, getattr(user, "is_admin", False), invited=invited, assignee=assignee,
    )
    content = await file.read()
    if len(content) == 0:
        raise HTTPException(400, "Пустой файл")
    if len(content) > _MAX_BYTES:
        raise HTTPException(413, "Файл больше 25 МБ — разделите на части")
    filename = file.filename or "file"
    mime = file.content_type or "application/octet-stream"
    s3_key = _build_key(job_id, user.id, filename)
    s3_service.upload_bytes(content, s3_key, mime)
    sha256 = hashlib.sha256(content).hexdigest()
    return {
        "s3_key": s3_key,
        "filename": filename,
        "mime": mime,
        "size_bytes": len(content),
        "sha256": sha256,
    }
