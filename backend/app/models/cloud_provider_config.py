"""Singleton config of active cloud providers (Timeweb / Yandex).

One row (``id=1``) keeps the provider flags per service (storage / cache / db)
and the Yandex Cloud credentials (encrypted with Fernet via crypto_service).
Timeweb stays the default — its credentials live in ``.env`` and act as the
bootstrap baseline; this table only overrides them when the admin flips a
switch.
"""

from sqlalchemy import Column, DateTime, Integer, LargeBinary, String
from sqlalchemy.sql import func

from app.database import Base


class CloudProviderConfig(Base):
    __tablename__ = "cloud_provider_config"

    id = Column(Integer, primary_key=True, default=1)
    storage_provider = Column(String(16), nullable=False, server_default="timeweb")
    cache_provider = Column(String(16), nullable=False, server_default="timeweb")
    db_provider = Column(String(16), nullable=False, server_default="timeweb")

    # Yandex Object Storage
    yc_s3_endpoint = Column(String(255), nullable=True)
    yc_s3_region = Column(String(32), nullable=True)
    yc_s3_access_key_enc = Column(LargeBinary, nullable=True)
    yc_s3_secret_key_enc = Column(LargeBinary, nullable=True)
    yc_s3_main_bucket = Column(String(63), nullable=True)
    yc_s3_portfolio_bucket = Column(String(63), nullable=True)
    yc_s3_employer_bucket = Column(String(63), nullable=True)
    yc_s3_public_url = Column(String(255), nullable=True)

    # Yandex IAM for per-tenant provisioning
    yc_master_sa_id = Column(String(64), nullable=True)
    yc_master_sa_key_enc = Column(LargeBinary, nullable=True)
    yc_folder_id = Column(String(64), nullable=True)
    yc_iam_endpoint = Column(String(255), nullable=True)

    # Yandex Managed Service for Valkey (Redis-compatible)
    yc_valkey_url_enc = Column(LargeBinary, nullable=True)

    # Yandex Managed Service for PostgreSQL (info-only; switching requires restart)
    yc_pg_host = Column(String(255), nullable=True)
    yc_pg_port = Column(Integer, nullable=True)
    yc_pg_database = Column(String(64), nullable=True)

    # Timeweb managed Redis (separate URL, fed from admin UI)
    tw_redis_url_enc = Column(LargeBinary, nullable=True)

    updated_at = Column(DateTime, server_default=func.now(), onupdate=func.now())
