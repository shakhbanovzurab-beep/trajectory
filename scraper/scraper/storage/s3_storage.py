"""Slug-keyed object writes. boto3 is sync → wrap each call in ``asyncio.to_thread``."""

from __future__ import annotations

import asyncio
import json
from datetime import UTC, datetime

from scraper.config import StorageSettings, load_settings
from scraper.exceptions import StorageError
from scraper.logging_setup import get_logger
from scraper.models.article import ArticleMetadata
from scraper.storage.s3_client import build_client, s3_config

logger = get_logger(__name__)


class S3Storage:
    """All writes against ``scientific-articles-trajectory`` go through here."""

    def __init__(self) -> None:
        self._cfg: StorageSettings = load_settings().storage
        self._client = build_client(s3_config())
        self._bucket = self._cfg.bucket

    async def put_pdf(self, slug: str, year: int | None, category: str, data: bytes) -> str:
        """Store a PDF blob under ``pdf/{category}/{year}/{slug}.pdf`` and return the key."""
        year_segment = str(year) if year else "unknown"
        key = f"{self._cfg.pdf_prefix}/{category}/{year_segment}/{slug}.pdf"
        await self._put(key, data, content_type="application/pdf")
        return key

    async def put_fulltext(self, slug: str, category: str, text: str) -> str:
        """Store body text under ``fulltext/{category}/{slug}.txt`` and return the key."""
        key = f"{self._cfg.fulltext_prefix}/{category}/{slug}.txt"
        await self._put(key, text.encode("utf-8"), content_type="text/plain; charset=utf-8")
        return key

    async def put_metadata(self, meta: ArticleMetadata) -> str:
        """Store a metadata JSON dump under ``metadata/{category}/{slug}.json``."""
        key = f"{self._cfg.metadata_prefix}/{meta.category}/{meta.slug}.json"
        body = meta.model_dump_json(exclude_none=False).encode("utf-8")
        await self._put(key, body, content_type="application/json; charset=utf-8")
        return key

    async def append_index(self, entry: dict[str, object], worker_id: str) -> None:
        """Append one NDJSON line to today's index shard for the entry's category."""
        category = str(entry.get("category") or "unknown")
        date_segment = datetime.now(tz=UTC).strftime("%Y-%m-%d")
        key = f"{self._cfg.index_prefix}/{category}/{date_segment}/part-{worker_id}.ndjson"
        existing = await self._safe_get(key)
        payload = existing + (json.dumps(entry, ensure_ascii=False) + "\n").encode("utf-8")
        await self._put(key, payload, content_type="application/x-ndjson")

    async def head_bucket(self) -> None:
        """Readiness probe — raises :class:`StorageError` when the bucket is unreachable."""
        try:
            await asyncio.to_thread(self._client.head_bucket, Bucket=self._bucket)
        except Exception as exc:  # noqa: BLE001 — surface every backend error uniformly
            raise StorageError(f"head_bucket failed: {exc}") from exc

    async def _put(self, key: str, body: bytes, *, content_type: str) -> None:
        """``put_object`` is idempotent — replay overwrites with the same payload."""
        try:
            await asyncio.to_thread(
                self._client.put_object,
                Bucket=self._bucket, Key=key, Body=body, ContentType=content_type,
            )
        except Exception as exc:  # noqa: BLE001
            raise StorageError(f"put_object {key}: {exc}") from exc
        logger.info("s3.put", key=key, size=len(body))

    async def _safe_get(self, key: str) -> bytes:
        """Return the object's bytes, or ``b''`` when the key does not exist yet."""
        try:
            response = await asyncio.to_thread(self._client.get_object, Bucket=self._bucket, Key=key)
        except Exception:  # noqa: BLE001 — boto raises a ClientError subclass on 404
            return b""
        return response["Body"].read()
