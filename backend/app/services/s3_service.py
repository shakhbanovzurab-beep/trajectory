import logging
from dataclasses import dataclass
from functools import lru_cache
from urllib.parse import quote

import boto3
from botocore.exceptions import ClientError

from app.config import settings

logger = logging.getLogger(__name__)

_client = None


def _get_client():
    global _client
    if _client is None:
        _client = boto3.client(
            "s3",
            endpoint_url=settings.s3_endpoint_url,
            aws_access_key_id=settings.s3_access_key,
            aws_secret_access_key=settings.s3_secret_key,
            region_name=settings.s3_region,
        )
    return _client


def _resume_key(user_id: str, filename: str) -> str:
    safe_name = quote(filename, safe=".-_")
    return f"{settings.s3_resume_prefix}/{user_id}/{safe_name}"


def upload_resume(user_id: str, filename: str, content: bytes, content_type: str) -> str:
    """Upload resume to S3. Returns the S3 key."""
    client = _get_client()
    key = _resume_key(user_id, filename)
    client.put_object(
        Bucket=settings.s3_bucket,
        Key=key,
        Body=content,
        ContentType=content_type,
        ContentDisposition=f'inline; filename="{quote(filename)}"',
    )
    logger.info("Uploaded resume to S3: %s", key)
    return key


def download_resume(key: str) -> tuple[bytes, str]:
    """Download resume from S3. Returns (content, content_type)."""
    client = _get_client()
    response = client.get_object(Bucket=settings.s3_bucket, Key=key)
    content = response["Body"].read()
    content_type = response.get("ContentType", "application/octet-stream")
    return content, content_type


def delete_resume(key: str) -> None:
    """Delete resume from S3."""
    client = _get_client()
    try:
        client.delete_object(Bucket=settings.s3_bucket, Key=key)
        logger.info("Deleted resume from S3: %s", key)
    except ClientError:
        logger.warning("Failed to delete resume from S3: %s", key)


@lru_cache(maxsize=512)
def _resolve_bucket(key: str) -> str:
    """Return which bucket contains the key (current or legacy). Result is cached."""
    client = _get_client()
    try:
        client.head_object(Bucket=settings.s3_bucket, Key=key)
        return settings.s3_bucket
    except ClientError as exc:
        code = exc.response.get("Error", {}).get("Code", "")
        if code in ("404", "NoSuchKey") and settings.s3_legacy_bucket:
            return settings.s3_legacy_bucket
        raise


def generate_presigned_url(key: str, expires_in: int = 3600) -> str:
    """Generate a presigned URL, automatically selecting the correct bucket."""
    client = _get_client()
    bucket = _resolve_bucket(key)
    return client.generate_presigned_url(
        "get_object",
        Params={"Bucket": bucket, "Key": key},
        ExpiresIn=expires_in,
    )


def generate_public_url(key: str, expires_in: int = 3600) -> str:
    """Return a cached proxy URL (nginx /s3/) when configured, otherwise a presigned URL."""
    if settings.s3_public_url:
        return f"/s3/{quote(key, safe='/-._')}"
    return generate_presigned_url(key, expires_in)


def get_file_content(key: str) -> tuple[bytes, str]:
    """Fetch raw file bytes from S3 with legacy bucket fallback."""
    client = _get_client()
    bucket = _resolve_bucket(key)
    response = client.get_object(Bucket=bucket, Key=key)
    content = response["Body"].read()
    content_type = response.get("ContentType", "application/octet-stream")
    return content, content_type


def upload_employer_file(
    employer_id: str, file_id: str, filename: str, content: bytes, content_type: str
) -> str:
    """Upload employer file to S3. Returns the S3 key."""
    client = _get_client()
    safe = quote(filename, safe=".-_")
    key = f"emp-{employer_id[:8]}/{file_id}/{safe}"
    client.put_object(
        Bucket=settings.s3_bucket,
        Key=key,
        Body=content,
        ContentType=content_type,
        ContentDisposition=f'attachment; filename="{quote(filename)}"',
    )
    logger.info("Uploaded employer file to S3: %s", key)
    return key


def upload_bytes(content: bytes, key: str, content_type: str) -> str:
    """Upload raw bytes under an explicit key. Returns the same key."""
    client = _get_client()
    client.put_object(
        Bucket=settings.s3_bucket, Key=key, Body=content, ContentType=content_type,
    )
    logger.info("Uploaded %d bytes to S3: %s", len(content), key)
    return key


def delete_object(key: str) -> None:
    """Delete a single object from S3 (best-effort)."""
    client = _get_client()
    bucket = _resolve_bucket(key)
    try:
        client.delete_object(Bucket=bucket, Key=key)
    except ClientError:
        logger.warning("Failed to delete S3 key: %s", key)


def delete_employer_files(keys: list[str]) -> None:
    """Batch-delete employer files from S3 (up to 1000 keys per call)."""
    if not keys:
        return
    client = _get_client()
    for i in range(0, len(keys), 1000):
        batch = [{"Key": k} for k in keys[i : i + 1000]]
        try:
            client.delete_objects(
                Bucket=settings.s3_bucket, Delete={"Objects": batch, "Quiet": True}
            )
        except ClientError:
            logger.warning("Failed to batch-delete %d S3 keys", len(batch))


# ── Per-company S3 bucket ──────────────────────────────────────────────────


@dataclass
class S3Config:
    bucket: str
    access_key: str
    secret_key: str
    endpoint_url: str
    region: str = "ru-1"
    public_url: str = ""


def global_s3_config() -> S3Config:
    """Return S3Config built from global .env settings."""
    return S3Config(
        bucket=settings.s3_bucket,
        access_key=settings.s3_access_key,
        secret_key=settings.s3_secret_key,
        endpoint_url=settings.s3_endpoint_url,
        region=settings.s3_region,
        public_url=settings.s3_public_url,
    )


class S3Bucket:
    """Thin boto3 wrapper bound to a specific S3 bucket + credentials."""

    def __init__(self, config: S3Config) -> None:
        self._cfg = config
        self._client = boto3.client(
            "s3",
            endpoint_url=config.endpoint_url,
            aws_access_key_id=config.access_key,
            aws_secret_access_key=config.secret_key,
            region_name=config.region,
        )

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
        """Return a direct public URL when configured, otherwise a presigned URL.

        Per-company buckets are created as public — objects are accessible
        without signing.  The key is re-encoded so that any percent-encoded
        characters in the S3 key (e.g. ``%20`` from filenames with spaces) are
        preserved literally in the URL path (``%20`` → ``%2520``).
        """
        if self._cfg.public_url:
            return f"{self._cfg.public_url}/{quote(key, safe='/-._')}"
        return self.presigned_url(key, expires_in)
