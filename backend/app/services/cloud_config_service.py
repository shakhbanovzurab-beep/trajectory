"""Active cloud provider configuration — resolved from DB with in-memory cache.

The CloudProviderConfig row is read at startup and after every admin update.
Sync getters return a process-local snapshot so that downstream sync code
(boto3 in s3_service) does not need an async DB session on every request.

Timeweb stays the bootstrap baseline; if the DB row is missing or a Yandex
field is empty the getters transparently fall back to the values from .env
via ``app.config.settings``.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass
from typing import Optional

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.models.cloud_provider_config import CloudProviderConfig
from app.services.crypto_service import decrypt_str
from app.services.s3_config import S3Config, global_s3_config

logger = logging.getLogger(__name__)


@dataclass
class ActiveCloudConfig:
    """Process-local snapshot of the resolved cloud configuration."""

    storage_provider: str = "timeweb"
    cache_provider: str = "timeweb"
    db_provider: str = "timeweb"
    storage: S3Config = None  # type: ignore[assignment]
    portfolio_bucket: str = ""
    employer_bucket: str = ""
    cache_url: str = ""


_snapshot: ActiveCloudConfig = ActiveCloudConfig(storage=global_s3_config())


def _decrypt_optional(blob: Optional[bytes]) -> str:
    if not blob:
        return ""
    try:
        return decrypt_str(blob)
    except Exception:  # noqa: BLE001
        logger.warning("cloud_config: failed to decrypt secret blob")
        return ""


def _yandex_storage_config(row: CloudProviderConfig) -> S3Config:
    # public_url empty → presigned URLs (private buckets, authorized access).
    return S3Config(
        bucket=row.yc_s3_main_bucket or "",
        access_key=_decrypt_optional(row.yc_s3_access_key_enc),
        secret_key=_decrypt_optional(row.yc_s3_secret_key_enc),
        endpoint_url=row.yc_s3_endpoint or "https://storage.yandexcloud.net",
        region=row.yc_s3_region or "ru-central1",
        public_url=row.yc_s3_public_url or "",
    )


def _resolve_storage(row: CloudProviderConfig) -> S3Config:
    if row.storage_provider == "yandex":
        cfg = _yandex_storage_config(row)
        if cfg.bucket and cfg.access_key and cfg.secret_key:
            return cfg
        logger.warning("cloud_config: storage_provider=yandex but creds incomplete; using Timeweb")
    return global_s3_config()


def _resolve_portfolio_bucket(row: CloudProviderConfig, storage: S3Config) -> str:
    if row.storage_provider == "yandex" and row.yc_s3_portfolio_bucket:
        return row.yc_s3_portfolio_bucket
    return storage.bucket


def _resolve_employer_bucket(row: CloudProviderConfig, storage: S3Config) -> str:
    if row.storage_provider == "yandex" and row.yc_s3_employer_bucket:
        return row.yc_s3_employer_bucket
    return storage.bucket


def _resolve_cache_url(row: CloudProviderConfig) -> str:
    if row.cache_provider == "yandex":
        url = _decrypt_optional(row.yc_valkey_url_enc)
        if url:
            return url
        logger.warning("cloud_config: cache_provider=yandex but Valkey URL missing; using .env")
    elif row.cache_provider == "timeweb":
        url = _decrypt_optional(row.tw_redis_url_enc)
        if url:
            return url
    return settings.redis_url


def _build_snapshot(row: Optional[CloudProviderConfig]) -> ActiveCloudConfig:
    if row is None:
        return ActiveCloudConfig(storage=global_s3_config(), cache_url=settings.redis_url)
    storage = _resolve_storage(row)
    return ActiveCloudConfig(
        storage_provider=row.storage_provider,
        cache_provider=row.cache_provider,
        db_provider=row.db_provider,
        storage=storage,
        portfolio_bucket=_resolve_portfolio_bucket(row, storage),
        employer_bucket=_resolve_employer_bucket(row, storage),
        cache_url=_resolve_cache_url(row),
    )


async def load_config_row(db: AsyncSession) -> Optional[CloudProviderConfig]:
    """Fetch the singleton row from DB. Returns None if the table is empty."""
    result = await db.execute(select(CloudProviderConfig).where(CloudProviderConfig.id == 1))
    return result.scalar_one_or_none()


async def refresh_snapshot(db: AsyncSession) -> ActiveCloudConfig:
    """Rebuild the in-memory snapshot from DB. Call after admin updates."""
    global _snapshot
    row = await load_config_row(db)
    _snapshot = _build_snapshot(row)
    return _snapshot


def get_snapshot() -> ActiveCloudConfig:
    return _snapshot


def get_storage_config() -> S3Config:
    return _snapshot.storage


def get_portfolio_bucket() -> str:
    return _snapshot.portfolio_bucket or _snapshot.storage.bucket


def get_employer_bucket() -> str:
    return _snapshot.employer_bucket or _snapshot.storage.bucket


def get_cache_url() -> str:
    return _snapshot.cache_url or settings.redis_url


# ── Mutations ──────────────────────────────────────────────────────────────


_PLAIN_FIELDS = (
    "storage_provider", "cache_provider", "db_provider",
    "yc_s3_endpoint", "yc_s3_region", "yc_s3_main_bucket",
    "yc_s3_portfolio_bucket", "yc_s3_employer_bucket", "yc_s3_public_url",
    "yc_master_sa_id", "yc_folder_id", "yc_iam_endpoint",
    "yc_pg_host", "yc_pg_port", "yc_pg_database",
)

_SECRET_FIELDS = {
    "yc_s3_access_key": "yc_s3_access_key_enc",
    "yc_s3_secret_key": "yc_s3_secret_key_enc",
    "yc_master_sa_key_json": "yc_master_sa_key_enc",
    "yc_valkey_url": "yc_valkey_url_enc",
    "tw_redis_url": "tw_redis_url_enc",
}


async def _ensure_row(db: AsyncSession) -> CloudProviderConfig:
    row = await load_config_row(db)
    if row is None:
        row = CloudProviderConfig(id=1)
        db.add(row)
        await db.flush()
    return row


def _apply_plain_fields(row: CloudProviderConfig, data: dict) -> None:
    for field in _PLAIN_FIELDS:
        if field in data and data[field] is not None:
            setattr(row, field, data[field])


def _apply_secret_fields(row: CloudProviderConfig, data: dict) -> None:
    from app.services.crypto_service import encrypt_str

    for input_field, db_field in _SECRET_FIELDS.items():
        if input_field in data and data[input_field]:
            setattr(row, db_field, encrypt_str(data[input_field]))


async def apply_update(db: AsyncSession, data: dict) -> ActiveCloudConfig:
    """Persist provided fields into the singleton row and refresh the snapshot."""
    row = await _ensure_row(db)
    _apply_plain_fields(row, data)
    _apply_secret_fields(row, data)
    await db.commit()
    return await refresh_snapshot(db)


def _load_sa_key_file(path: str) -> str:
    if not path:
        return ""
    try:
        with open(path, encoding="utf-8") as f:
            return f.read()
    except OSError:
        logger.warning("cloud_config bootstrap: SA key file unreadable: %s", path)
        return ""


def _bootstrap_payload_from_settings() -> dict:
    """Build a CloudConfigUpdate-style dict from .env Yandex settings."""
    payload: dict = {}
    plain_map = {
        "yc_s3_endpoint": settings.yc_s3_endpoint,
        "yc_s3_region": settings.yc_s3_region,
        "yc_s3_main_bucket": settings.yc_s3_main_bucket,
        "yc_s3_portfolio_bucket": settings.yc_s3_portfolio_bucket,
        "yc_s3_employer_bucket": settings.yc_s3_employer_bucket,
        "yc_s3_public_url": settings.yc_s3_public_url,
        "yc_folder_id": settings.yc_folder_id,
        "yc_master_sa_id": settings.yc_master_sa_id,
        "yc_iam_endpoint": settings.yc_iam_endpoint,
        "yc_pg_host": settings.yc_pg_host,
        "yc_pg_port": settings.yc_pg_port,
        "yc_pg_database": settings.yc_pg_database,
        "yc_s3_access_key": settings.yc_s3_access_key,
        "yc_s3_secret_key": settings.yc_s3_secret_key,
        "yc_valkey_url": settings.yc_valkey_url,
    }
    for key, val in plain_map.items():
        if val:
            payload[key] = val
    sa_key = _load_sa_key_file(settings.yc_master_sa_key_file)
    if sa_key:
        payload["yc_master_sa_key_json"] = sa_key
    return payload


async def bootstrap_from_settings(db: AsyncSession) -> ActiveCloudConfig:
    """One-shot: copy .env YC_* values into the DB row if it lacks Yandex creds.

    Idempotent: only fills empty fields. Once the admin edits something via the
    UI it stays — bootstrap never overwrites filled values.
    """
    row = await _ensure_row(db)
    payload = _bootstrap_payload_from_settings()
    if not payload:
        return await refresh_snapshot(db)

    plain_target = {
        f: payload[f] for f in _PLAIN_FIELDS
        if f in payload and not getattr(row, f, None)
    }
    secret_target = {
        f: payload[f] for f in _SECRET_FIELDS
        if f in payload and not getattr(row, _SECRET_FIELDS[f], None)
    }
    if not plain_target and not secret_target:
        return await refresh_snapshot(db)

    _apply_plain_fields(row, plain_target)
    _apply_secret_fields(row, secret_target)
    await db.commit()
    logger.info(
        "cloud_config bootstrap: filled %d plain + %d secret field(s) from .env",
        len(plain_target), len(secret_target),
    )
    return await refresh_snapshot(db)
