"""S3Config dataclass + .env-based default. Extracted so that both
``s3_service`` and ``cloud_config_service`` can depend on it without forming a
circular import.
"""

from dataclasses import dataclass

from app.config import settings


@dataclass
class S3Config:
    bucket: str
    access_key: str
    secret_key: str
    endpoint_url: str
    region: str = "ru-1"
    public_url: str = ""


def global_s3_config() -> S3Config:
    """Return S3Config built from global .env settings (Timeweb bootstrap)."""
    return S3Config(
        bucket=settings.s3_bucket,
        access_key=settings.s3_access_key,
        secret_key=settings.s3_secret_key,
        endpoint_url=settings.s3_endpoint_url,
        region=settings.s3_region,
        public_url=settings.s3_public_url,
    )
