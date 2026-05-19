"""Article persistence — UPSERT by ``slug`` for replay safety."""

from __future__ import annotations

from typing import Any

from sqlalchemy import select
from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.ext.asyncio import AsyncSession

from scraper.db.orm import ArticleRow
from scraper.enums import ArticleStatus
from scraper.models.article import ArticleMetadata


def _row_payload(meta: ArticleMetadata, category: str) -> dict[str, Any]:
    """Flatten an :class:`ArticleMetadata` into kwargs accepted by ``ArticleRow``."""
    return {
        "slug": meta.slug,
        "article_url": meta.article_url,
        "pdf_url": meta.pdf_url,
        "title": meta.title,
        "authors": [a.model_dump() for a in meta.authors],
        "abstract": meta.abstract,
        "keywords": meta.keywords,
        "journal": meta.journal,
        "year": meta.year,
        "issue": meta.issue,
        "volume": meta.volume,
        "issn": meta.issn,
        "eissn": meta.eissn,
        "publisher": meta.publisher,
        "udc": meta.udc,
        "doi": meta.doi,
        "category": category,
        "tags": meta.tags,
        "is_vak": meta.is_vak,
    }


class ArticleRepo:
    """All reads/writes against the ``articles`` table."""

    def __init__(self, session: AsyncSession) -> None:
        self._session = session

    async def upsert_metadata(self, meta: ArticleMetadata, category: str) -> None:
        """Insert a metadata-stage record; on slug collision update the metadata fields."""
        payload = _row_payload(meta, category)
        payload["status"] = ArticleStatus.METADATA.value
        stmt = pg_insert(ArticleRow).values(**payload)
        update_cols = {k: stmt.excluded[k] for k in payload if k != "slug"}
        await self._session.execute(
            stmt.on_conflict_do_update(index_elements=[ArticleRow.slug], set_=update_cols)
        )

    async def set_fulltext(
        self, slug: str, *, s3_key: str, content_hash: str, references_payload: list[dict[str, Any]]
    ) -> None:
        """Mark the fulltext stage complete for ``slug``."""
        await self._update(
            slug,
            s3_fulltext_key=s3_key,
            content_hash=content_hash,
            references=references_payload,
            status=ArticleStatus.FULLTEXT.value,
        )

    async def set_pdf(self, slug: str, *, s3_key: str) -> None:
        """Mark the PDF stage complete — final transition for the article."""
        await self._update(slug, s3_pdf_key=s3_key, status=ArticleStatus.COMPLETE.value)

    async def set_metadata_s3(self, slug: str, s3_key: str) -> None:
        """Record where the metadata JSON dump landed in S3."""
        await self._update(slug, s3_metadata_key=s3_key)

    async def mark_failed(self, slug: str) -> None:
        """Terminal failure — the article will be retried only by manual replay."""
        await self._update(slug, status=ArticleStatus.FAILED.value)

    async def get_by_slug(self, slug: str) -> ArticleRow | None:
        """Return the row for ``slug`` or ``None`` when absent."""
        result = await self._session.execute(select(ArticleRow).where(ArticleRow.slug == slug))
        return result.scalar_one_or_none()

    async def _update(self, slug: str, **values: Any) -> None:
        row = await self.get_by_slug(slug)
        if row is None:
            return
        for key, value in values.items():
            setattr(row, key, value)
