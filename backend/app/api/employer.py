import base64
import logging

from fastapi import APIRouter, Depends, HTTPException, UploadFile, File
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.user import User
from app.models.company_profile import CompanyProfile
from app.services.auth_service import get_employer_user
from app.services.company_member_service import resolve_owner_id
from app.services import cloud_config_service, timeweb_service, yandex_cloud_service
from app.services.cloud_config_service import load_config_row
from app.schemas.employer import (
    CompanyProfileCreate,
    CompanyProfileUpdate,
    CompanyProfileSchema,
)

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/employer", tags=["employer"])


# ── Helpers ──────────────────────────────────────────────────────


async def _unique_slug(base_slug: str, db: AsyncSession) -> str:
    """Return base_slug if free, otherwise base_slug2, base_slug3, … (DB check)."""
    candidate = base_slug
    counter = 2
    while True:
        taken = await db.execute(
            select(CompanyProfile.id).where(CompanyProfile.company_slug == candidate)
        )
        if taken.scalar_one_or_none() is None:
            return candidate
        candidate = f"{base_slug}{counter}"[:63]
        counter += 1


async def _provision_via_timeweb(
    profile: CompanyProfile,
    company_name: str,
    db: AsyncSession,
) -> None:
    import asyncio
    import threading

    base = timeweb_service.slugify(company_name) or "emp"
    slug = await _unique_slug(base, db)
    creds = await asyncio.to_thread(
        timeweb_service.provision_bucket_and_dns, slug
    )
    if creds:
        for key, value in creds.items():
            setattr(profile, key, value)
        await db.commit()
        await db.refresh(profile)

    bucket_id = creds.get("tw_bucket_id", "") if creds else ""
    if bucket_id and slug:
        threading.Thread(
            target=timeweb_service.provision_bind_and_ssl,
            args=(bucket_id, slug),
            daemon=True,
        ).start()


async def _provision_via_yandex(
    profile: CompanyProfile,
    employer_id: str,
    db: AsyncSession,
) -> None:
    import asyncio

    row = await load_config_row(db)
    if not row or not row.yc_folder_id or not row.yc_master_sa_key_enc:
        logger.info("Yandex master SA not configured — skipping employer provisioning")
        return
    creds = await asyncio.to_thread(
        yandex_cloud_service.provision_tenant_iam,
        tenant_kind="employer",
        tenant_id=employer_id,
        folder_id=row.yc_folder_id,
        master_sa_key_enc=bytes(row.yc_master_sa_key_enc),
        bucket=row.yc_s3_employer_bucket or row.yc_s3_main_bucket or "",
        public_url=row.yc_s3_public_url or "",
    )
    if not creds:
        return
    for key, value in creds.items():
        if hasattr(profile, key):
            setattr(profile, key, value)
    await db.commit()
    await db.refresh(profile)


async def _provision_storage(
    profile: CompanyProfile,
    company_name: str,
    employer_id: str,
    db: AsyncSession,
) -> None:
    """Provision storage for the company on the active cloud provider (best-effort)."""
    try:
        if cloud_config_service.get_snapshot().storage_provider == "yandex":
            await _provision_via_yandex(profile, employer_id, db)
        else:
            await _provision_via_timeweb(profile, company_name, db)
    except Exception:  # noqa: BLE001
        logger.exception("Storage provisioning failed for employer %s", employer_id)


# ── Company Profile ──────────────────────────────────────────────


@router.get("/company", response_model=CompanyProfileSchema | None)
async def get_company_profile(
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    owner_id = await resolve_owner_id(db, user)
    result = await db.execute(select(CompanyProfile).where(CompanyProfile.user_id == owner_id))
    return result.scalar_one_or_none()


@router.post("/company", response_model=CompanyProfileSchema)
async def create_company_profile(
    data: CompanyProfileCreate,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    owner_id = await resolve_owner_id(db, user)
    if owner_id != user.id:
        raise HTTPException(status_code=403, detail="Вы уже состоите в компании")
    existing = await db.execute(select(CompanyProfile).where(CompanyProfile.user_id == user.id))
    if existing.scalar_one_or_none():
        raise HTTPException(status_code=400, detail="Company profile already exists")

    profile = CompanyProfile(user_id=user.id, **data.model_dump())
    db.add(profile)
    await db.commit()
    await db.refresh(profile)

    await _provision_storage(profile, data.company_name, user.id, db)

    return profile


@router.put("/company", response_model=CompanyProfileSchema)
async def update_company_profile(
    data: CompanyProfileUpdate,
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    owner_id = await resolve_owner_id(db, user)
    result = await db.execute(select(CompanyProfile).where(CompanyProfile.user_id == owner_id))
    profile = result.scalar_one_or_none()
    if not profile:
        raise HTTPException(status_code=404, detail="Company profile not found")

    for field, value in data.model_dump(exclude_unset=True).items():
        setattr(profile, field, value)
    await db.commit()
    await db.refresh(profile)
    return profile


@router.post("/company/logo")
async def upload_company_logo(
    file: UploadFile = File(...),
    user: User = Depends(get_employer_user),
    db: AsyncSession = Depends(get_db),
):
    owner_id = await resolve_owner_id(db, user)
    result = await db.execute(select(CompanyProfile).where(CompanyProfile.user_id == owner_id))
    profile = result.scalar_one_or_none()
    if not profile:
        raise HTTPException(status_code=404, detail="Company profile not found")

    contents = await file.read()
    b64 = base64.b64encode(contents).decode()
    profile.logo_url = f"data:{file.content_type};base64,{b64}"
    await db.commit()
    return {"logo_url": profile.logo_url}
