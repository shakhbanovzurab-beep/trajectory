"""Admin endpoints for cloud provider configuration (Timeweb / Yandex switcher)."""

import logging

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.cloud_provider_config import CloudProviderConfig
from app.models.user import User
from app.schemas.cloud_config import (
    CloudConfigResponse,
    CloudConfigTestRequest,
    CloudConfigTestResponse,
    CloudConfigUpdate,
    _mask,
)
from app.services import cloud_config_service, yandex_cloud_service
from app.services.auth_service import get_admin_user
from app.services.crypto_service import decrypt_str

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/admin", tags=["admin-cloud"])


def _row_to_response(row: CloudProviderConfig | None) -> CloudConfigResponse:
    if row is None:
        return CloudConfigResponse(
            storage_provider="timeweb", cache_provider="timeweb", db_provider="timeweb",
        )
    access_masked = ""
    if row.yc_s3_access_key_enc:
        try:
            access_masked = _mask(decrypt_str(bytes(row.yc_s3_access_key_enc)))
        except Exception:  # noqa: BLE001
            access_masked = "***"
    return CloudConfigResponse(
        storage_provider=row.storage_provider or "timeweb",
        cache_provider=row.cache_provider or "timeweb",
        db_provider=row.db_provider or "timeweb",
        yc_s3_endpoint=row.yc_s3_endpoint,
        yc_s3_region=row.yc_s3_region,
        yc_s3_access_key_masked=access_masked,
        yc_s3_secret_configured=bool(row.yc_s3_secret_key_enc),
        yc_s3_main_bucket=row.yc_s3_main_bucket,
        yc_s3_portfolio_bucket=row.yc_s3_portfolio_bucket,
        yc_s3_employer_bucket=row.yc_s3_employer_bucket,
        yc_s3_public_url=row.yc_s3_public_url,
        yc_master_sa_id=row.yc_master_sa_id,
        yc_master_sa_key_configured=bool(row.yc_master_sa_key_enc),
        yc_folder_id=row.yc_folder_id,
        yc_iam_endpoint=row.yc_iam_endpoint,
        yc_valkey_configured=bool(row.yc_valkey_url_enc),
        yc_pg_host=row.yc_pg_host,
        yc_pg_port=row.yc_pg_port,
        yc_pg_database=row.yc_pg_database,
        tw_redis_configured=bool(row.tw_redis_url_enc),
    )


@router.get("/cloud-config", response_model=CloudConfigResponse)
async def get_cloud_config(
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    row = await cloud_config_service.load_config_row(db)
    return _row_to_response(row)


@router.put("/cloud-config", response_model=CloudConfigResponse)
async def update_cloud_config(
    req: CloudConfigUpdate,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    payload = req.model_dump(exclude_unset=True)
    if not payload:
        raise HTTPException(status_code=400, detail="No fields to update")
    await cloud_config_service.apply_update(db, payload)
    row = await cloud_config_service.load_config_row(db)
    return _row_to_response(row)


def _test_storage(payload: CloudConfigUpdate, provider: str) -> CloudConfigTestResponse:
    if provider != "yandex":
        return CloudConfigTestResponse(ok=True, detail="Timeweb storage uses .env credentials")
    bucket = payload.yc_s3_main_bucket or ""
    access = payload.yc_s3_access_key or ""
    secret = payload.yc_s3_secret_key or ""
    if not (bucket and access and secret):
        return CloudConfigTestResponse(ok=False, detail="bucket/access/secret are required")
    try:
        yandex_cloud_service.test_object_storage(
            endpoint=payload.yc_s3_endpoint or "",
            region=payload.yc_s3_region or "",
            access_key=access,
            secret_key=secret,
            bucket=bucket,
        )
    except yandex_cloud_service.YandexCloudError as exc:
        return CloudConfigTestResponse(ok=False, detail=str(exc))
    return CloudConfigTestResponse(ok=True, detail="head_bucket succeeded")


async def _test_cache(payload: CloudConfigUpdate, provider: str) -> CloudConfigTestResponse:
    url = payload.yc_valkey_url if provider == "yandex" else payload.tw_redis_url
    if not url:
        return CloudConfigTestResponse(ok=False, detail="URL is required")
    try:
        import redis.asyncio as aioredis

        client = aioredis.from_url(url, decode_responses=True, socket_connect_timeout=3)
        try:
            await client.ping()
        finally:
            await client.aclose()
    except Exception as exc:  # noqa: BLE001
        return CloudConfigTestResponse(ok=False, detail=f"PING failed: {exc}")
    return CloudConfigTestResponse(ok=True, detail="PING ok")


@router.post("/cloud-config/test", response_model=CloudConfigTestResponse)
async def test_cloud_config(
    req: CloudConfigTestRequest,
    admin: User = Depends(get_admin_user),
):
    if req.kind == "storage":
        return _test_storage(req.payload, req.provider)
    if req.kind == "cache":
        return await _test_cache(req.payload, req.provider)
    raise HTTPException(status_code=400, detail="Unsupported test kind")
