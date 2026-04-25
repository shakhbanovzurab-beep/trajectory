"""S3-обёртка для работы с персональным бакетом конкретного пользователя.

Provision: создаём бакет на Timeweb (или fallback в MinIO) → шифруем
credentials → сохраняем в `tenant_buckets`. Дальше CRUD-операции (upload,
list, delete, presigned URL) ходят с этими credentials в этот конкретный
бакет.
"""

from dataclasses import dataclass
from datetime import UTC, datetime
from typing import IO

import boto3
from botocore.client import BaseClient
from botocore.config import Config
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.tenant_bucket import TenantBucket
from app.models.user import User
from app.services import encryption, timeweb_service


@dataclass(frozen=True)
class FileObject:
    key: str
    size: int
    last_modified: datetime
    content_type: str = "application/octet-stream"


def _build_client(bucket: TenantBucket) -> BaseClient:
    return boto3.client(
        "s3",
        endpoint_url=bucket.endpoint_url,
        aws_access_key_id=encryption.decrypt(bucket.access_key_encrypted),
        aws_secret_access_key=encryption.decrypt(bucket.secret_key_encrypted),
        region_name=bucket.region,
        config=Config(signature_version="s3v4"),
    )


def _slug_for_user(user: User) -> str:
    base = (user.username or user.full_name or user.email.split("@")[0] or "user").lower()
    return timeweb_service.slugify(base)


async def get_bucket(session: AsyncSession, user_id: int) -> TenantBucket | None:
    result = await session.execute(
        select(TenantBucket).where(TenantBucket.user_id == user_id)
    )
    return result.scalar_one_or_none()


async def ensure_bucket(session: AsyncSession, user: User) -> TenantBucket:
    """Идемпотентно: возвращает существующий бакет или провижионит новый."""
    existing = await get_bucket(session, user.id)
    if existing:
        return existing
    provisioned = timeweb_service.provision_bucket(user.id, _slug_for_user(user))
    bucket = TenantBucket(
        user_id=user.id,
        provider="timeweb",
        bucket_name=provisioned.bucket_name,
        bucket_external_id=provisioned.bucket_external_id,
        endpoint_url=provisioned.endpoint_url,
        access_key_encrypted=encryption.encrypt(provisioned.access_key),
        secret_key_encrypted=encryption.encrypt(provisioned.secret_key),
    )
    session.add(bucket)
    await session.commit()
    await session.refresh(bucket)
    return bucket


def upload_object(bucket: TenantBucket, key: str, fileobj: IO[bytes], content_type: str) -> None:
    client = _build_client(bucket)
    client.upload_fileobj(
        fileobj,
        bucket.bucket_name,
        key,
        ExtraArgs={"ContentType": content_type},
    )


def delete_object(bucket: TenantBucket, key: str) -> None:
    client = _build_client(bucket)
    client.delete_object(Bucket=bucket.bucket_name, Key=key)


def list_objects(bucket: TenantBucket, prefix: str = "") -> list[FileObject]:
    client = _build_client(bucket)
    response = client.list_objects_v2(Bucket=bucket.bucket_name, Prefix=prefix)
    return [
        FileObject(
            key=item["Key"],
            size=int(item.get("Size", 0)),
            last_modified=item.get("LastModified") or datetime.now(UTC),
        )
        for item in response.get("Contents", [])
    ]


def presigned_url(bucket: TenantBucket, key: str, expires_in: int = 3600) -> str:
    client = _build_client(bucket)
    return client.generate_presigned_url(
        "get_object",
        Params={"Bucket": bucket.bucket_name, "Key": key},
        ExpiresIn=expires_in,
    )
