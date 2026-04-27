"""LMS media library: uploads images/GIFs/short video to S3 and
registers them so authors can embed into block/markdown content.

Path convention: `lms-media/{course_id}/{uuid}.{ext}`.
"""

from __future__ import annotations

import mimetypes
import uuid
from typing import Any

from fastapi import HTTPException, UploadFile
from sqlalchemy import delete as sa_delete
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.lms import LMSMedia
from app.services import s3_service

ALLOWED_MIME = {
    "image/png", "image/jpeg", "image/gif", "image/webp", "image/svg+xml",
    "video/mp4", "video/webm", "audio/mpeg", "audio/ogg", "audio/wav",
    "application/pdf",
}
MAX_BYTES = 50 * 1024 * 1024  # 50 MB


def _public_url(s3_key: str) -> str:
    """Return a URL the browser can load this media from."""
    return s3_service.generate_public_url(s3_key)


def _to_row(media: LMSMedia) -> dict[str, Any]:
    return {
        "id": media.id, "course_id": media.course_id, "s3_key": media.s3_key,
        "url": _public_url(media.s3_key), "mime_type": media.mime_type,
        "byte_size": media.byte_size, "filename": media.filename,
        "alt": media.alt, "width": media.width, "height": media.height,
        "created_at": media.created_at,
    }


def _guess_ext(filename: str, mime_type: str) -> str:
    ext = mimetypes.guess_extension(mime_type or "") or ""
    if not ext and "." in filename:
        ext = "." + filename.rsplit(".", 1)[-1]
    return ext.lower() or ".bin"


async def _read_upload(upload: UploadFile) -> bytes:
    data = await upload.read()
    if len(data) > MAX_BYTES:
        raise HTTPException(413, "Файл больше 50 МБ")
    return data


def _validate_mime(mime: str) -> None:
    if mime not in ALLOWED_MIME:
        raise HTTPException(415, f"Тип файла {mime} не поддерживается")


async def upload_media(
    db: AsyncSession, course_id: int, user_id: str, upload: UploadFile,
    alt: str | None,
) -> dict[str, Any]:
    mime = upload.content_type or "application/octet-stream"
    _validate_mime(mime)
    data = await _read_upload(upload)

    ext = _guess_ext(upload.filename or "", mime)
    key = f"lms-media/{course_id}/{uuid.uuid4().hex}{ext}"
    s3_service.upload_bytes(data, key, content_type=mime)

    media = LMSMedia(
        course_id=course_id, uploaded_by=user_id, s3_key=key,
        mime_type=mime, byte_size=len(data),
        filename=(upload.filename or key)[:255], alt=alt,
    )
    db.add(media)
    await db.commit()
    await db.refresh(media)
    return _to_row(media)


async def list_course_media(
    db: AsyncSession, course_id: int, limit: int = 200,
) -> list[dict[str, Any]]:
    q = (
        select(LMSMedia)
        .where(LMSMedia.course_id == course_id)
        .order_by(LMSMedia.created_at.desc())
        .limit(limit)
    )
    rows = (await db.execute(q)).scalars().all()
    return [_to_row(m) for m in rows]


async def delete_media(
    db: AsyncSession, media_id: int, course_id: int,
) -> None:
    media = await db.get(LMSMedia, media_id)
    if media is None or media.course_id != course_id:
        raise HTTPException(404, "Файл не найден")
    try:
        s3_service.delete_object(media.s3_key)
    except Exception as exc:  # noqa: BLE001 — best-effort cleanup
        # S3 delete is best-effort; DB row removal is authoritative.
        import logging
        logging.getLogger(__name__).warning("S3 delete failed: %s", exc)
    await db.execute(sa_delete(LMSMedia).where(LMSMedia.id == media_id))
    await db.commit()
