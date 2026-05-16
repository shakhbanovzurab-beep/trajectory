"""File storage API for employers (15 GB Google Drive-like)."""
import logging
import uuid
from typing import Optional

from botocore.exceptions import ClientError
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile
from fastapi.responses import RedirectResponse, Response
from pydantic import BaseModel
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.company_profile import CompanyProfile
from app.models.employer_file import EmployerFile
from app.models.user import User
from app.services import cloud_config_service
from app.services.s3_service import S3Bucket, S3Config, global_s3_config
from app.services.url_shortener import shorten
from app.services.auth_service import get_employer_user

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/employer/files", tags=["employer-files"])

STORAGE_LIMIT_BYTES: int = 250 * 1024 ** 3  # 250 GB
MAX_PREVIEW_BYTES: int = 10 * 1024 * 1024  # 10 MB


# ── Per-company S3 ─────────────────────────────────────────────────────────


def _yandex_employer_bucket(profile: Optional[CompanyProfile]) -> S3Bucket:
    """Return a shared-employer-bucket binding for Yandex provider."""
    snap = cloud_config_service.get_snapshot()
    storage = snap.storage
    access = (profile.tw_access_key if profile else "") or storage.access_key
    secret = (profile.tw_secret_key if profile else "") or storage.secret_key
    cfg = S3Config(
        bucket=snap.employer_bucket or storage.bucket,
        access_key=access,
        secret_key=secret,
        endpoint_url=storage.endpoint_url,
        region=storage.region,
        public_url=storage.public_url,
    )
    return S3Bucket(cfg)


def _timeweb_employer_bucket(profile: Optional[CompanyProfile]) -> S3Bucket:
    if profile and profile.tw_access_key and profile.tw_bucket_name:
        from app.config import settings
        public = (
            f"https://{profile.tw_subdomain}"
            if profile.tw_subdomain
            else settings.s3_public_url
        )
        cfg = S3Config(
            bucket=profile.tw_bucket_name,
            access_key=profile.tw_access_key,
            secret_key=profile.tw_secret_key,
            endpoint_url=settings.s3_endpoint_url,
            region=settings.s3_region,
            public_url=public,
        )
        return S3Bucket(cfg)
    return S3Bucket(global_s3_config())


async def _employer_bucket(employer_id: str, db: AsyncSession) -> S3Bucket:
    """Return an S3Bucket for the employer, picking the active provider."""
    result = await db.execute(
        select(CompanyProfile).where(CompanyProfile.user_id == employer_id)
    )
    profile = result.scalar_one_or_none()
    if cloud_config_service.get_snapshot().storage_provider == "yandex":
        return _yandex_employer_bucket(profile)
    return _timeweb_employer_bucket(profile)


# ── Schemas ────────────────────────────────────────────────────────────────

class FileItemSchema(BaseModel):
    id: str
    name: str
    is_folder: bool
    parent_id: Optional[str]
    size: int
    mime_type: Optional[str]
    created_at: str
    short_url: Optional[str] = None

    model_config = {"from_attributes": True}


class StorageStatsSchema(BaseModel):
    used_bytes: int
    limit_bytes: int
    file_count: int


class CreateFolderBody(BaseModel):
    name: str
    parent_id: Optional[str] = None


class RenameBody(BaseModel):
    name: str


class MoveBody(BaseModel):
    parent_id: Optional[str] = None


class ShareLinkSchema(BaseModel):
    url: str
    expires_in: int


class BulkDeleteBody(BaseModel):
    ids: list[str]


# ── Helpers ────────────────────────────────────────────────────────────────

def _to_schema(row: EmployerFile) -> FileItemSchema:
    return FileItemSchema(
        id=row.id,
        name=row.name,
        is_folder=row.is_folder,
        parent_id=row.parent_id,
        size=row.size,
        mime_type=row.mime_type,
        created_at=row.created_at.isoformat() if row.created_at else "",
    )


async def _get_file_or_404(
    file_id: str, employer_id: str, db: AsyncSession
) -> EmployerFile:
    row = await db.get(EmployerFile, file_id)
    if not row or row.employer_id != employer_id:
        raise HTTPException(404, "File not found")
    return row


async def _used_bytes(employer_id: str, db: AsyncSession) -> int:
    result = await db.execute(
        select(func.coalesce(func.sum(EmployerFile.size), 0)).where(
            EmployerFile.employer_id == employer_id,
            EmployerFile.is_folder == False,  # noqa: E712
        )
    )
    return int(result.scalar() or 0)


async def _collect_descendant_keys(
    folder_id: str, employer_id: str, db: AsyncSession
) -> list[str]:
    """Recursively collect all S3 keys under a folder."""
    keys: list[str] = []
    stack = [folder_id]
    while stack:
        current = stack.pop()
        rows = (
            await db.execute(
                select(EmployerFile).where(
                    EmployerFile.parent_id == current,
                    EmployerFile.employer_id == employer_id,
                )
            )
        ).scalars().all()
        for child in rows:
            if child.is_folder:
                stack.append(child.id)
            elif child.s3_key:
                keys.append(child.s3_key)
    return keys


async def _delete_one_record(
    fid: str, employer_id: str, db: AsyncSession
) -> list[str]:
    """Delete one file/folder record. Returns S3 keys to purge. Does not commit."""
    row = await db.get(EmployerFile, fid)
    if not row or row.employer_id != employer_id:
        return []
    if row.is_folder:
        keys = await _collect_descendant_keys(fid, employer_id, db)
        await db.execute(delete(EmployerFile).where(EmployerFile.id == fid))
        return keys
    key_list = [row.s3_key] if row.s3_key else []
    await db.delete(row)
    return key_list


async def _validate_parent_folder(
    parent_id: Optional[str], employer_id: str, db: AsyncSession
) -> None:
    """Raise 400 if parent_id is set but invalid for this employer."""
    if not parent_id:
        return
    parent = await db.get(EmployerFile, parent_id)
    if not parent or parent.employer_id != employer_id or not parent.is_folder:
        raise HTTPException(400, "Invalid parent folder")


# ── Endpoints ──────────────────────────────────────────────────────────────

@router.get("/storage-stats", response_model=StorageStatsSchema)
async def get_storage_stats(
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(
            func.coalesce(func.sum(EmployerFile.size), 0),
            func.count(EmployerFile.id),
        ).where(
            EmployerFile.employer_id == user.id,
            EmployerFile.is_folder == False,  # noqa: E712
        )
    )
    used, count = result.one()
    return StorageStatsSchema(
        used_bytes=int(used or 0),
        limit_bytes=STORAGE_LIMIT_BYTES,
        file_count=int(count or 0),
    )


@router.get("/list", response_model=list[FileItemSchema])
async def list_files(
    parent_id: Optional[str] = Query(None),
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(EmployerFile)
            .where(
                EmployerFile.employer_id == user.id,
                EmployerFile.parent_id == parent_id,
            )
            .order_by(EmployerFile.is_folder.desc(), EmployerFile.name)
        )
    ).scalars().all()
    return [_to_schema(r) for r in rows]


@router.post("/folder", response_model=FileItemSchema, status_code=201)
async def create_folder(
    body: CreateFolderBody,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    await _validate_parent_folder(body.parent_id, user.id, db)
    folder = EmployerFile(
        id=str(uuid.uuid4()),
        employer_id=user.id,
        name=body.name.strip()[:500],
        is_folder=True,
        parent_id=body.parent_id,
    )
    db.add(folder)
    await db.commit()
    await db.refresh(folder)
    return _to_schema(folder)


@router.post("/upload", response_model=FileItemSchema, status_code=201)
async def upload_file(
    file: UploadFile,
    parent_id: Optional[str] = Query(None),
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    await _validate_parent_folder(parent_id, user.id, db)

    content = await file.read()
    file_size = len(content)

    used = await _used_bytes(user.id, db)
    if used + file_size > STORAGE_LIMIT_BYTES:
        raise HTTPException(413, "Storage quota exceeded (15 GB)")

    file_id = str(uuid.uuid4())
    filename = file.filename or "file"
    mime = file.content_type or "application/octet-stream"

    bucket = await _employer_bucket(user.id, db)
    s3_key = bucket.upload_employer_file(user.id, file_id, filename, content, mime)
    short = shorten(bucket.public_url(s3_key))

    record = EmployerFile(
        id=file_id,
        employer_id=user.id,
        name=filename[:500],
        is_folder=False,
        parent_id=parent_id,
        s3_key=s3_key,
        short_url=short,
        size=file_size,
        mime_type=mime,
    )
    db.add(record)
    await db.commit()
    await db.refresh(record)
    return _to_schema(record)


@router.get("/content/{file_id}")
async def get_file_content(
    file_id: str,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    """Proxy file content through backend (avoids CORS with S3)."""
    row = await _get_file_or_404(file_id, user.id, db)
    if row.is_folder or not row.s3_key:
        raise HTTPException(400, "Cannot fetch content of a folder")
    if row.size > MAX_PREVIEW_BYTES:
        raise HTTPException(413, "File too large for preview")
    mime = row.mime_type or "application/octet-stream"
    try:
        bucket = await _employer_bucket(user.id, db)
        content, _ = bucket.get_content(row.s3_key)
    except ClientError:
        raise HTTPException(404, "File not found in storage")
    return Response(content=content, media_type=mime)


@router.get("/download/{file_id}")
async def download_file(
    file_id: str,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    row = await _get_file_or_404(file_id, user.id, db)
    if row.is_folder or not row.s3_key:
        raise HTTPException(400, "Cannot download a folder")
    bucket = await _employer_bucket(user.id, db)
    url = bucket.presigned_url(row.s3_key, expires_in=300)
    return RedirectResponse(url, status_code=302)


@router.get("/download-url/{file_id}", response_model=ShareLinkSchema)
async def get_download_url(
    file_id: str,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    """Return a short-lived presigned URL for direct browser download."""
    row = await _get_file_or_404(file_id, user.id, db)
    if row.is_folder or not row.s3_key:
        raise HTTPException(400, "Cannot download a folder")
    if not row.short_url:
        bucket = await _employer_bucket(user.id, db)
        row.short_url = shorten(bucket.public_url(row.s3_key))
        await db.commit()
    return ShareLinkSchema(url=row.short_url, expires_in=3600)


@router.post("/bulk-delete", status_code=204)
async def bulk_delete_files(
    body: BulkDeleteBody,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    all_keys: list[str] = []
    for fid in body.ids[:200]:
        keys = await _delete_one_record(fid, user.id, db)
        all_keys.extend(keys)
    if all_keys:
        bucket = await _employer_bucket(user.id, db)
        bucket.delete_files(all_keys)
    await db.commit()


@router.patch("/{file_id}", response_model=FileItemSchema)
async def rename_file(
    file_id: str,
    body: RenameBody,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    row = await _get_file_or_404(file_id, user.id, db)
    row.name = body.name.strip()[:500]
    await db.commit()
    await db.refresh(row)
    return _to_schema(row)


@router.patch("/{file_id}/move", response_model=FileItemSchema)
async def move_file(
    file_id: str,
    body: MoveBody,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    row = await _get_file_or_404(file_id, user.id, db)
    await _validate_parent_folder(body.parent_id, user.id, db)
    row.parent_id = body.parent_id
    await db.commit()
    await db.refresh(row)
    return _to_schema(row)


@router.delete("/{file_id}", status_code=204)
async def delete_file(
    file_id: str,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    row = await _get_file_or_404(file_id, user.id, db)

    bucket = await _employer_bucket(user.id, db)
    if row.is_folder:
        keys = await _collect_descendant_keys(file_id, user.id, db)
        bucket.delete_files(keys)
        await db.execute(delete(EmployerFile).where(EmployerFile.id == file_id))
    else:
        if row.s3_key:
            bucket.delete_files([row.s3_key])
        await db.delete(row)

    await db.commit()


@router.post("/{file_id}/share", response_model=ShareLinkSchema)
async def share_file(
    file_id: str,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    row = await _get_file_or_404(file_id, user.id, db)
    if row.is_folder or not row.s3_key:
        raise HTTPException(400, "Cannot share a folder")
    if not row.short_url:
        bucket = await _employer_bucket(user.id, db)
        row.short_url = shorten(bucket.public_url(row.s3_key))
        await db.commit()
    expires_in = 7 * 24 * 3600
    return ShareLinkSchema(url=row.short_url, expires_in=expires_in)
