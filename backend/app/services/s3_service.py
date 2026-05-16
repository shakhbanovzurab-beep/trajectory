import logging
from urllib.parse import quote

import boto3
from botocore.exceptions import ClientError

from app.config import settings
from app.services.s3_config import S3Config, global_s3_config

logger = logging.getLogger(__name__)

# Re-export for backwards compatibility — callers still do
# ``from app.services.s3_service import S3Config, global_s3_config``.
__all__ = [
    "S3Config",
    "global_s3_config",
    "upload_resume",
    "download_resume",
    "delete_resume",
    "generate_presigned_url",
    "generate_public_url",
    "get_file_content",
    "upload_employer_file",
    "upload_bytes",
    "delete_object",
    "delete_employer_files",
    "S3Bucket",
]


def _active_config() -> S3Config:
    """Return the currently active S3Config from cloud_config snapshot.

    Lazy import avoids the circular dependency cloud_config_service -> s3_service.
    """
    from app.services.cloud_config_service import get_storage_config

    cfg = get_storage_config()
    return cfg if cfg.bucket else global_s3_config()


def _build_client(cfg: S3Config):
    return boto3.client(
        "s3",
        endpoint_url=cfg.endpoint_url,
        aws_access_key_id=cfg.access_key,
        aws_secret_access_key=cfg.secret_key,
        region_name=cfg.region,
    )


def _client_and_bucket() -> tuple:
    cfg = _active_config()
    return _build_client(cfg), cfg.bucket


def _resume_key(user_id: str, filename: str) -> str:
    safe_name = quote(filename, safe=".-_")
    return f"{settings.s3_resume_prefix}/{user_id}/{safe_name}"


def upload_resume(user_id: str, filename: str, content: bytes, content_type: str) -> str:
    """Upload resume to S3. Returns the S3 key."""
    client, bucket = _client_and_bucket()
    key = _resume_key(user_id, filename)
    client.put_object(
        Bucket=bucket,
        Key=key,
        Body=content,
        ContentType=content_type,
        ContentDisposition=f'inline; filename="{quote(filename)}"',
    )
    logger.info("Uploaded resume to S3: %s", key)
    return key


def download_resume(key: str) -> tuple[bytes, str]:
    """Download resume from S3. Returns (content, content_type)."""
    client, bucket = _client_and_bucket()
    response = client.get_object(Bucket=bucket, Key=key)
    content = response["Body"].read()
    content_type = response.get("ContentType", "application/octet-stream")
    return content, content_type


def delete_resume(key: str) -> None:
    """Delete resume from S3."""
    client, bucket = _client_and_bucket()
    try:
        client.delete_object(Bucket=bucket, Key=key)
        logger.info("Deleted resume from S3: %s", key)
    except ClientError:
        logger.warning("Failed to delete resume from S3: %s", key)


def _resolve_bucket(key: str) -> str:
    """Return which bucket contains the key (current or legacy)."""
    client, bucket = _client_and_bucket()
    try:
        client.head_object(Bucket=bucket, Key=key)
        return bucket
    except ClientError as exc:
        code = exc.response.get("Error", {}).get("Code", "")
        if code in ("404", "NoSuchKey") and settings.s3_legacy_bucket:
            return settings.s3_legacy_bucket
        raise


def generate_presigned_url(key: str, expires_in: int = 3600) -> str:
    """Generate a presigned URL, automatically selecting the correct bucket."""
    client, _ = _client_and_bucket()
    bucket = _resolve_bucket(key)
    return client.generate_presigned_url(
        "get_object",
        Params={"Bucket": bucket, "Key": key},
        ExpiresIn=expires_in,
    )


def generate_public_url(key: str, expires_in: int = 3600) -> str:
    """Return a cached proxy URL (nginx /s3/) when configured, otherwise a presigned URL."""
    cfg = _active_config()
    if cfg.public_url:
        return f"/s3/{quote(key, safe='/-._')}"
    return generate_presigned_url(key, expires_in)


def get_file_content(key: str) -> tuple[bytes, str]:
    """Fetch raw file bytes from S3 with legacy bucket fallback."""
    client, _ = _client_and_bucket()
    bucket = _resolve_bucket(key)
    response = client.get_object(Bucket=bucket, Key=key)
    content = response["Body"].read()
    content_type = response.get("ContentType", "application/octet-stream")
    return content, content_type


def upload_employer_file(
    employer_id: str, file_id: str, filename: str, content: bytes, content_type: str
) -> str:
    """Upload employer file to S3. Returns the S3 key."""
    from app.services.cloud_config_service import get_employer_bucket

    client = _build_client(_active_config())
    bucket = get_employer_bucket()
    safe = quote(filename, safe=".-_")
    key = f"emp-{employer_id[:8]}/{file_id}/{safe}"
    client.put_object(
        Bucket=bucket,
        Key=key,
        Body=content,
        ContentType=content_type,
        ContentDisposition=f'attachment; filename="{quote(filename)}"',
    )
    logger.info("Uploaded employer file to S3: %s", key)
    return key


def upload_bytes(content: bytes, key: str, content_type: str) -> str:
    """Upload raw bytes under an explicit key. Returns the same key."""
    client, bucket = _client_and_bucket()
    client.put_object(
        Bucket=bucket, Key=key, Body=content, ContentType=content_type,
    )
    logger.info("Uploaded %d bytes to S3: %s", len(content), key)
    return key


def delete_object(key: str) -> None:
    """Delete a single object from S3 (best-effort)."""
    client, _ = _client_and_bucket()
    bucket = _resolve_bucket(key)
    try:
        client.delete_object(Bucket=bucket, Key=key)
    except ClientError:
        logger.warning("Failed to delete S3 key: %s", key)


def delete_employer_files(keys: list[str]) -> None:
    """Batch-delete employer files from S3 (up to 1000 keys per call)."""
    if not keys:
        return
    client, bucket = _client_and_bucket()
    for i in range(0, len(keys), 1000):
        batch = [{"Key": k} for k in keys[i : i + 1000]]
        try:
            client.delete_objects(
                Bucket=bucket, Delete={"Objects": batch, "Quiet": True}
            )
        except ClientError:
            logger.warning("Failed to batch-delete %d S3 keys", len(batch))


# ── Per-company S3 bucket ──────────────────────────────────────────────────


class S3Bucket:
    """Thin boto3 wrapper bound to a specific S3 bucket + credentials."""

    def __init__(self, config: S3Config) -> None:
        self._cfg = config
        self._client = _build_client(config)

    def upload_employer_file(
        self,
        employer_id: str,
        file_id: str,
        filename: str,
        content: bytes,
        content_type: str,
    ) -> str:
        """Upload file and return its S3 key."""
        safe = quote(filename, safe=".-_")
        key = f"emp-{employer_id[:8]}/{file_id}/{safe}"
        self._client.put_object(
            Bucket=self._cfg.bucket,
            Key=key,
            Body=content,
            ContentType=content_type,
            ContentDisposition=f'attachment; filename="{quote(filename)}"',
        )
        logger.info("Uploaded employer file: %s", key)
        return key

    def upload_student_portfolio_file(
        self,
        student_id: str,
        file_id: str,
        filename: str,
        content: bytes,
        content_type: str,
    ) -> str:
        """Upload student portfolio file and return its S3 key."""
        safe = quote(filename, safe=".-_")
        key = f"stu-{student_id[:8]}/{file_id}/{safe}"
        self._client.put_object(
            Bucket=self._cfg.bucket,
            Key=key,
            Body=content,
            ContentType=content_type,
            ContentDisposition=f'attachment; filename="{quote(filename)}"',
        )
        logger.info("Uploaded student portfolio file: %s", key)
        return key

    def delete_files(self, keys: list[str]) -> None:
        """Batch-delete keys from this bucket."""
        if not keys:
            return
        for i in range(0, len(keys), 1000):
            batch = [{"Key": k} for k in keys[i : i + 1000]]
            try:
                self._client.delete_objects(
                    Bucket=self._cfg.bucket,
                    Delete={"Objects": batch, "Quiet": True},
                )
            except ClientError:
                logger.warning("Failed to batch-delete %d keys", len(batch))

    def get_content(self, key: str) -> tuple[bytes, str]:
        """Fetch raw file bytes. Returns (content, content_type)."""
        response = self._client.get_object(Bucket=self._cfg.bucket, Key=key)
        return response["Body"].read(), response.get("ContentType", "application/octet-stream")

    def presigned_url(self, key: str, expires_in: int = 3600) -> str:
        """Generate a presigned download URL."""
        return self._client.generate_presigned_url(
            "get_object",
            Params={"Bucket": self._cfg.bucket, "Key": key},
            ExpiresIn=expires_in,
        )

    def public_url(self, key: str, expires_in: int = 3600) -> str:
        """Return a direct public URL when configured, otherwise a presigned URL."""
        if self._cfg.public_url:
            return f"{self._cfg.public_url}/{quote(key, safe='/-._')}"
        return self.presigned_url(key, expires_in)
