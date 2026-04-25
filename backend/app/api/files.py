"""Файловое API: upload/list/delete/presigned URL в персональный S3-бакет."""

import re
import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from sqlalchemy.ext.asyncio import AsyncSession

from app.db import get_session
from app.models.user import User
from app.schemas.file import FileItem, FileUrl
from app.services import storage_service
from app.services.auth_service import get_current_user

router = APIRouter(prefix="/api/me/files", tags=["files"])

_MAX_FILE_BYTES = 25 * 1024 * 1024  # 25 МБ
_SAFE_NAME_RE = re.compile(r"[^a-zA-Z0-9._-]+")


def _safe_key(filename: str) -> str:
    base = _SAFE_NAME_RE.sub("-", filename or "file").strip("-") or "file"
    timestamp = datetime.now(UTC).strftime("%Y%m%d-%H%M%S")
    return f"uploads/{timestamp}-{uuid.uuid4().hex[:8]}-{base[:80]}"


@router.get("", response_model=list[FileItem])
async def list_files(
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> list[FileItem]:
    bucket = await storage_service.ensure_bucket(session, current)
    items = storage_service.list_objects(bucket)
    return [
        FileItem(
            key=item.key,
            size=item.size,
            last_modified=item.last_modified,
            url=storage_service.presigned_url(bucket, item.key),
        )
        for item in items
    ]


@router.post("/upload", response_model=FileItem, status_code=status.HTTP_201_CREATED)
async def upload_file(
    file: UploadFile = File(...),
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> FileItem:
    if file.size and file.size > _MAX_FILE_BYTES:
        raise HTTPException(
            status.HTTP_413_REQUEST_ENTITY_TOO_LARGE,
            f"Файл больше {_MAX_FILE_BYTES // 1024 // 1024} МБ",
        )
    bucket = await storage_service.ensure_bucket(session, current)
    key = _safe_key(file.filename or "file")
    storage_service.upload_object(
        bucket, key, file.file, file.content_type or "application/octet-stream"
    )
    return FileItem(
        key=key,
        size=file.size or 0,
        last_modified=datetime.now(UTC),
        url=storage_service.presigned_url(bucket, key),
    )


@router.delete("/{key:path}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_file(
    key: str,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> None:
    bucket = await storage_service.ensure_bucket(session, current)
    storage_service.delete_object(bucket, key)


@router.get("/{key:path}/url", response_model=FileUrl)
async def file_url(
    key: str,
    session: AsyncSession = Depends(get_session),
    current: User = Depends(get_current_user),
) -> FileUrl:
    bucket = await storage_service.ensure_bucket(session, current)
    return FileUrl(key=key, url=storage_service.presigned_url(bucket, key))
