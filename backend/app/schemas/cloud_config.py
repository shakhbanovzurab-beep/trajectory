"""Admin schemas for /admin/cloud-config endpoints."""

from typing import Literal, Optional

from pydantic import BaseModel

ProviderName = Literal["timeweb", "yandex"]
TestKind = Literal["storage", "cache"]


def _mask(value: Optional[str]) -> str:
    if not value:
        return ""
    if len(value) <= 4:
        return "***"
    return f"***{value[-4:]}"


class CloudConfigResponse(BaseModel):
    storage_provider: ProviderName
    cache_provider: ProviderName
    db_provider: ProviderName

    yc_s3_endpoint: Optional[str] = None
    yc_s3_region: Optional[str] = None
    yc_s3_access_key_masked: str = ""
    yc_s3_secret_configured: bool = False
    yc_s3_main_bucket: Optional[str] = None
    yc_s3_portfolio_bucket: Optional[str] = None
    yc_s3_employer_bucket: Optional[str] = None
    yc_s3_public_url: Optional[str] = None
    yc_master_sa_id: Optional[str] = None
    yc_master_sa_key_configured: bool = False
    yc_folder_id: Optional[str] = None
    yc_iam_endpoint: Optional[str] = None

    yc_valkey_configured: bool = False
    yc_pg_host: Optional[str] = None
    yc_pg_port: Optional[int] = None
    yc_pg_database: Optional[str] = None

    tw_redis_configured: bool = False


class CloudConfigUpdate(BaseModel):
    storage_provider: Optional[ProviderName] = None
    cache_provider: Optional[ProviderName] = None
    db_provider: Optional[ProviderName] = None

    yc_s3_endpoint: Optional[str] = None
    yc_s3_region: Optional[str] = None
    yc_s3_access_key: Optional[str] = None
    yc_s3_secret_key: Optional[str] = None
    yc_s3_main_bucket: Optional[str] = None
    yc_s3_portfolio_bucket: Optional[str] = None
    yc_s3_employer_bucket: Optional[str] = None
    yc_s3_public_url: Optional[str] = None
    yc_master_sa_id: Optional[str] = None
    yc_master_sa_key_json: Optional[str] = None  # authorized key JSON from Yandex
    yc_folder_id: Optional[str] = None
    yc_iam_endpoint: Optional[str] = None

    yc_valkey_url: Optional[str] = None
    yc_pg_host: Optional[str] = None
    yc_pg_port: Optional[int] = None
    yc_pg_database: Optional[str] = None

    tw_redis_url: Optional[str] = None


class CloudConfigTestRequest(BaseModel):
    kind: TestKind
    provider: ProviderName
    payload: CloudConfigUpdate


class CloudConfigTestResponse(BaseModel):
    ok: bool
    detail: str = ""
