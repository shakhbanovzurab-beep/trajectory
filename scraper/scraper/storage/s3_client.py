"""boto3 client factory — same shape as ``backend/app/services/s3_service.py``."""

from __future__ import annotations

from dataclasses import dataclass

import boto3

from scraper.config import load_settings


@dataclass(frozen=True)
class S3Config:
    """Minimal credentials + endpoint bundle, mirroring the backend dataclass."""

    bucket: str
    access_key: str
    secret_key: str
    endpoint_url: str
    region: str


def s3_config() -> S3Config:
    """Build an :class:`S3Config` from process-wide settings."""
    s = load_settings()
    return S3Config(
        bucket=s.storage.bucket,
        access_key=s.s3_access_key,
        secret_key=s.s3_secret_key,
        endpoint_url=s.s3_endpoint_url,
        region=s.s3_region,
    )


def build_client(cfg: S3Config):
    """Return a configured boto3 ``s3`` client."""
    return boto3.client(
        "s3",
        endpoint_url=cfg.endpoint_url,
        aws_access_key_id=cfg.access_key,
        aws_secret_access_key=cfg.secret_key,
        region_name=cfg.region,
    )
