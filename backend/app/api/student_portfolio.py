"""Portfolio file storage API for students with consent gate + per-student S3 bucket."""
import asyncio
import logging
import threading
import uuid
from datetime import datetime, timezone
from typing import Optional

from botocore.exceptions import ClientError
from fastapi import APIRouter, Depends, HTTPException, Query, UploadFile
from fastapi.responses import RedirectResponse, Response
from pydantic import BaseModel
from sqlalchemy import delete, func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.models.student_portfolio_file import StudentPortfolioFile
from app.models.user import User
from app.services import cloud_config_service, timeweb_service, yandex_cloud_service
from app.services.cloud_config_service import load_config_row
from app.services.s3_service import S3Bucket, S3Config, global_s3_config
from app.services.url_shortener import shorten
from app.services.auth_service import get_current_user

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/student/portfolio", tags=["student-portfolio"])

STORAGE_LIMIT_BYTES: int = 25 * 1024 ** 3  # 25 GB
MAX_PREVIEW_BYTES: int = 10 * 1024 * 1024  # 10 MB


# ── S3 bucket resolution ────────────────────────────────────────────────────

def _yandex_student_bucket(student: User) -> S3Bucket:
    """Return a shared-portfolio-bucket binding for Yandex provider."""
    snap = cloud_config_service.get_snapshot()
    storage = snap.storage
    access = student.portfolio_access_key or storage.access_key
    secret = student.portfolio_secret_key or storage.secret_key
    cfg = S3Config(
        bucket=snap.portfolio_bucket or storage.bucket,
        access_key=access,
        secret_key=secret,
        endpoint_url=storage.endpoint_url,
        region=storage.region,
        public_url=storage.public_url,
    )
    return S3Bucket(cfg)


def _timeweb_student_bucket(student: User) -> S3Bucket:
    """Return the student's per-tenant Timeweb bucket or the global fallback."""
    if student.portfolio_access_key and student.portfolio_bucket_name:
        public = (
            f"https://{student.portfolio_subdomain}"
            if student.portfolio_subdomain
            else settings.s3_public_url
        )
        cfg = S3Config(
            bucket=student.portfolio_bucket_name,
            access_key=student.portfolio_access_key,
            secret_key=student.portfolio_secret_key,
            endpoint_url=settings.s3_endpoint_url,
            region=settings.s3_region,
            public_url=public,
        )
        return S3Bucket(cfg)
    return S3Bucket(global_s3_config())


async def _student_bucket(student: User) -> S3Bucket:
    """Return an S3Bucket for the student, picking the active provider."""
    if cloud_config_service.get_snapshot().storage_provider == "yandex":
        return _yandex_student_bucket(student)
    return _timeweb_student_bucket(student)


async def _provision_via_timeweb(student_id: str, db: AsyncSession) -> None:
    slug = f"stu-{student_id[:8]}"
    creds = await asyncio.to_thread(timeweb_service.provision_bucket_and_dns, slug)
    if not creds:
        return
    student = await db.get(User, student_id)
    if not student:
        return
    student.portfolio_bucket_id = creds.get("tw_bucket_id")
    student.portfolio_bucket_name = creds.get("tw_bucket_name")
    student.portfolio_access_key = creds.get("tw_access_key")
    student.portfolio_secret_key = creds.get("tw_secret_key")
    student.portfolio_subdomain = creds.get("tw_subdomain")
    await db.commit()

    bucket_id = creds.get("tw_bucket_id", "")
    if bucket_id and slug:
        threading.Thread(
            target=timeweb_service.provision_bind_and_ssl,
            args=(bucket_id, slug),
            daemon=True,
        ).start()


async def _provision_via_yandex(student_id: str, db: AsyncSession) -> None:
    row = await load_config_row(db)
    if not row or not row.yc_folder_id or not row.yc_master_sa_key_enc:
        logger.info("Yandex master SA not configured — skipping per-student provisioning")
        return
    creds = await asyncio.to_thread(
        yandex_cloud_service.provision_tenant_iam,
        tenant_kind="student",
        tenant_id=student_id,
        folder_id=row.yc_folder_id,
        master_sa_key_enc=bytes(row.yc_master_sa_key_enc),
        bucket=row.yc_s3_portfolio_bucket or row.yc_s3_main_bucket or "",
        public_url=row.yc_s3_public_url or "",
    )
    if not creds:
        return
    student = await db.get(User, student_id)
    if not student:
        return
    student.portfolio_bucket_id = creds.get("tw_bucket_id")
    student.portfolio_bucket_name = creds.get("tw_bucket_name")
    student.portfolio_access_key = creds.get("tw_access_key")
    student.portfolio_secret_key = creds.get("tw_secret_key")
    student.portfolio_subdomain = ""
    await db.commit()


async def _provision_student_storage(student_id: str, db: AsyncSession) -> None:
    """Provision per-student credentials on the active cloud provider (best-effort)."""
    try:
        if cloud_config_service.get_snapshot().storage_provider == "yandex":
            await _provision_via_yandex(student_id, db)
        else:
            await _provision_via_timeweb(student_id, db)
    except Exception:  # noqa: BLE001
        logger.exception("Portfolio bucket provisioning failed for %s", student_id)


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


class ConsentSchema(BaseModel):
    accepted: bool
    accepted_at: Optional[str] = None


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

def _to_schema(row: StudentPortfolioFile) -> FileItemSchema:
    return FileItemSchema(
        id=row.id,
        name=row.name,
        is_folder=row.is_folder,
        parent_id=row.parent_id,
        size=row.size,
        mime_type=row.mime_type,
        created_at=row.created_at.isoformat() if row.created_at else "",
        short_url=row.short_url,
    )


async def _get_file_or_404(
    file_id: str, student_id: str, db: AsyncSession
) -> StudentPortfolioFile:
    row = await db.get(StudentPortfolioFile, file_id)
    if not row or row.student_id != student_id:
        raise HTTPException(404, "File not found")
    return row


async def _used_bytes(student_id: str, db: AsyncSession) -> int:
    result = await db.execute(
        select(func.coalesce(func.sum(StudentPortfolioFile.size), 0)).where(
            StudentPortfolioFile.student_id == student_id,
            StudentPortfolioFile.is_folder == False,  # noqa: E712
        )
    )
    return int(result.scalar() or 0)


async def _collect_descendant_keys(
    folder_id: str, student_id: str, db: AsyncSession
) -> list[str]:
    keys: list[str] = []
    stack = [folder_id]
    while stack:
        current = stack.pop()
        rows = (
            await db.execute(
                select(StudentPortfolioFile).where(
                    StudentPortfolioFile.parent_id == current,
                    StudentPortfolioFile.student_id == student_id,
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
    fid: str, student_id: str, db: AsyncSession
) -> list[str]:
    row = await db.get(StudentPortfolioFile, fid)
    if not row or row.student_id != student_id:
        return []
    if row.is_folder:
        keys = await _collect_descendant_keys(fid, student_id, db)
        await db.execute(delete(StudentPortfolioFile).where(StudentPortfolioFile.id == fid))
        return keys
    key_list = [row.s3_key] if row.s3_key else []
    await db.delete(row)
    return key_list


async def _validate_parent_folder(
    parent_id: Optional[str], student_id: str, db: AsyncSession
) -> None:
    if not parent_id:
        return
    parent = await db.get(StudentPortfolioFile, parent_id)
    if not parent or parent.student_id != student_id or not parent.is_folder:
        raise HTTPException(400, "Invalid parent folder")


def _require_consent(student: User) -> None:
    if not student.portfolio_consent_at:
        raise HTTPException(
            status_code=403,
            detail="Portfolio consent not given — accept the visibility terms first",
        )


async def _require_viewer(
    student_id: str, viewer: User, db: AsyncSession
) -> User:
    """Return the target student; raise 403 if viewer is not allowed to view."""
    target = await db.get(User, student_id)
    if not target:
        raise HTTPException(404, "Student not found")
    if viewer.id == student_id:
        return target
    if viewer.is_admin or viewer.is_employer:
        if not target.portfolio_consent_at:
            raise HTTPException(
                403, "Student has not consented to portfolio visibility"
            )
        return target
    raise HTTPException(403, "Not allowed")


# ── Consent ────────────────────────────────────────────────────────────────

@router.get("/consent", response_model=ConsentSchema)
async def get_consent(
    user: User = Depends(get_current_user),
):
    return ConsentSchema(
        accepted=user.portfolio_consent_at is not None,
        accepted_at=user.portfolio_consent_at.isoformat() if user.portfolio_consent_at else None,
    )


@router.post("/consent", response_model=ConsentSchema)
async def accept_consent(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    if user.portfolio_consent_at is None:
        user.portfolio_consent_at = datetime.now(timezone.utc)
        await db.commit()
        await db.refresh(user)
        if not user.portfolio_bucket_name and settings.timeweb_api_token:
            asyncio.create_task(_provision_student_storage(user.id, db))
    return ConsentSchema(
        accepted=True,
        accepted_at=user.portfolio_consent_at.isoformat(),
    )


# ── Self endpoints (owner) ─────────────────────────────────────────────────

@router.get("/storage-stats", response_model=StorageStatsSchema)
async def get_storage_stats(
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    result = await db.execute(
        select(
            func.coalesce(func.sum(StudentPortfolioFile.size), 0),
            func.count(StudentPortfolioFile.id),
        ).where(
            StudentPortfolioFile.student_id == user.id,
            StudentPortfolioFile.is_folder == False,  # noqa: E712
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
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    rows = (
        await db.execute(
            select(StudentPortfolioFile)
            .where(
                StudentPortfolioFile.student_id == user.id,
                StudentPortfolioFile.parent_id == parent_id,
            )
            .order_by(StudentPortfolioFile.is_folder.desc(), StudentPortfolioFile.name)
        )
    ).scalars().all()
    return [_to_schema(r) for r in rows]


@router.post("/folder", response_model=FileItemSchema, status_code=201)
async def create_folder(
    body: CreateFolderBody,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _require_consent(user)
    await _validate_parent_folder(body.parent_id, user.id, db)
    folder = StudentPortfolioFile(
        id=str(uuid.uuid4()),
        student_id=user.id,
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
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _require_consent(user)
    await _validate_parent_folder(parent_id, user.id, db)

    content = await file.read()
    file_size = len(content)

    used = await _used_bytes(user.id, db)
    if used + file_size > STORAGE_LIMIT_BYTES:
        raise HTTPException(413, "Storage quota exceeded (25 GB)")

    file_id = str(uuid.uuid4())
    filename = file.filename or "file"
    mime = file.content_type or "application/octet-stream"

    bucket = await _student_bucket(user)
    s3_key = bucket.upload_student_portfolio_file(user.id, file_id, filename, content, mime)
    short = shorten(bucket.public_url(s3_key))

    record = StudentPortfolioFile(
        id=file_id,
        student_id=user.id,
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
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    row = await _get_file_or_404(file_id, user.id, db)
    if row.is_folder or not row.s3_key:
        raise HTTPException(400, "Cannot fetch content of a folder")
    if row.size > MAX_PREVIEW_BYTES:
        raise HTTPException(413, "File too large for preview")
    mime = row.mime_type or "application/octet-stream"
    try:
        bucket = await _student_bucket(user)
        content, _ = bucket.get_content(row.s3_key)
    except ClientError:
        raise HTTPException(404, "File not found in storage")
    return Response(content=content, media_type=mime)


@router.get("/download/{file_id}")
async def download_file(
    file_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    row = await _get_file_or_404(file_id, user.id, db)
    if row.is_folder or not row.s3_key:
        raise HTTPException(400, "Cannot download a folder")
    bucket = await _student_bucket(user)
    url = bucket.presigned_url(row.s3_key, expires_in=300)
    return RedirectResponse(url, status_code=302)


@router.get("/download-url/{file_id}", response_model=ShareLinkSchema)
async def get_download_url(
    file_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    row = await _get_file_or_404(file_id, user.id, db)
    if row.is_folder or not row.s3_key:
        raise HTTPException(400, "Cannot download a folder")
    if not row.short_url:
        bucket = await _student_bucket(user)
        row.short_url = shorten(bucket.public_url(row.s3_key))
        await db.commit()
    return ShareLinkSchema(url=row.short_url, expires_in=3600)


@router.post("/bulk-delete", status_code=204)
async def bulk_delete_files(
    body: BulkDeleteBody,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _require_consent(user)
    all_keys: list[str] = []
    for fid in body.ids[:200]:
        keys = await _delete_one_record(fid, user.id, db)
        all_keys.extend(keys)
    if all_keys:
        bucket = await _student_bucket(user)
        bucket.delete_files(all_keys)
    await db.commit()


@router.patch("/{file_id}", response_model=FileItemSchema)
async def rename_file(
    file_id: str,
    body: RenameBody,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _require_consent(user)
    row = await _get_file_or_404(file_id, user.id, db)
    row.name = body.name.strip()[:500]
    await db.commit()
    await db.refresh(row)
    return _to_schema(row)


@router.patch("/{file_id}/move", response_model=FileItemSchema)
async def move_file(
    file_id: str,
    body: MoveBody,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _require_consent(user)
    row = await _get_file_or_404(file_id, user.id, db)
    await _validate_parent_folder(body.parent_id, user.id, db)
    row.parent_id = body.parent_id
    await db.commit()
    await db.refresh(row)
    return _to_schema(row)


@router.delete("/{file_id}", status_code=204)
async def delete_file(
    file_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _require_consent(user)
    row = await _get_file_or_404(file_id, user.id, db)

    bucket = await _student_bucket(user)
    if row.is_folder:
        keys = await _collect_descendant_keys(file_id, user.id, db)
        bucket.delete_files(keys)
        await db.execute(delete(StudentPortfolioFile).where(StudentPortfolioFile.id == file_id))
    else:
        if row.s3_key:
            bucket.delete_files([row.s3_key])
        await db.delete(row)

    await db.commit()


@router.post("/{file_id}/share", response_model=ShareLinkSchema)
async def share_file(
    file_id: str,
    user: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    _require_consent(user)
    row = await _get_file_or_404(file_id, user.id, db)
    if row.is_folder or not row.s3_key:
        raise HTTPException(400, "Cannot share a folder")
    if not row.short_url:
        bucket = await _student_bucket(user)
        row.short_url = shorten(bucket.public_url(row.s3_key))
        await db.commit()
    expires_in = 7 * 24 * 3600
    return ShareLinkSchema(url=row.short_url, expires_in=expires_in)


# ── Read-only endpoints for employers/admins to browse a student's portfolio ─

@router.get("/by-student/{student_id}/storage-stats", response_model=StorageStatsSchema)
async def viewer_storage_stats(
    student_id: str,
    viewer: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _require_viewer(student_id, viewer, db)
    result = await db.execute(
        select(
            func.coalesce(func.sum(StudentPortfolioFile.size), 0),
            func.count(StudentPortfolioFile.id),
        ).where(
            StudentPortfolioFile.student_id == student_id,
            StudentPortfolioFile.is_folder == False,  # noqa: E712
        )
    )
    used, count = result.one()
    return StorageStatsSchema(
        used_bytes=int(used or 0),
        limit_bytes=STORAGE_LIMIT_BYTES,
        file_count=int(count or 0),
    )


@router.get("/by-student/{student_id}/list", response_model=list[FileItemSchema])
async def viewer_list_files(
    student_id: str,
    parent_id: Optional[str] = Query(None),
    viewer: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    await _require_viewer(student_id, viewer, db)
    rows = (
        await db.execute(
            select(StudentPortfolioFile)
            .where(
                StudentPortfolioFile.student_id == student_id,
                StudentPortfolioFile.parent_id == parent_id,
            )
            .order_by(StudentPortfolioFile.is_folder.desc(), StudentPortfolioFile.name)
        )
    ).scalars().all()
    return [_to_schema(r) for r in rows]


@router.get("/by-student/{student_id}/content/{file_id}")
async def viewer_file_content(
    student_id: str,
    file_id: str,
    viewer: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    student = await _require_viewer(student_id, viewer, db)
    row = await _get_file_or_404(file_id, student_id, db)
    if row.is_folder or not row.s3_key:
        raise HTTPException(400, "Cannot fetch content of a folder")
    if row.size > MAX_PREVIEW_BYTES:
        raise HTTPException(413, "File too large for preview")
    mime = row.mime_type or "application/octet-stream"
    try:
        bucket = await _student_bucket(student)
        content, _ = bucket.get_content(row.s3_key)
    except ClientError:
        raise HTTPException(404, "File not found in storage")
    return Response(content=content, media_type=mime)


@router.get("/by-student/{student_id}/download/{file_id}")
async def viewer_download_file(
    student_id: str,
    file_id: str,
    viewer: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    student = await _require_viewer(student_id, viewer, db)
    row = await _get_file_or_404(file_id, student_id, db)
    if row.is_folder or not row.s3_key:
        raise HTTPException(400, "Cannot download a folder")
    bucket = await _student_bucket(student)
    url = bucket.presigned_url(row.s3_key, expires_in=300)
    return RedirectResponse(url, status_code=302)


@router.get("/by-student/{student_id}/download-url/{file_id}", response_model=ShareLinkSchema)
async def viewer_download_url(
    student_id: str,
    file_id: str,
    viewer: User = Depends(get_current_user),
    db: AsyncSession = Depends(get_db),
):
    student = await _require_viewer(student_id, viewer, db)
    row = await _get_file_or_404(file_id, student_id, db)
    if row.is_folder or not row.s3_key:
        raise HTTPException(400, "Cannot download a folder")
    if not row.short_url:
        bucket = await _student_bucket(student)
        row.short_url = shorten(bucket.public_url(row.s3_key))
        await db.commit()
    return ShareLinkSchema(url=row.short_url, expires_in=3600)
