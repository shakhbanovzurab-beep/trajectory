"""PDF stage: download the binary, verify, store under ``pdf/{category}/{year}/{slug}.pdf``."""

from __future__ import annotations

from scraper.db.repositories import ArticleRepo, CheckpointRepo
from scraper.enums import TaskKind
from scraper.logging_setup import get_logger
from scraper.models.task import TaskPayload
from scraper.observability.metrics import metrics
from scraper.pipeline.context import StageContext

logger = get_logger(__name__)


class PdfStage:
    """Final stage: store the PDF and mark the article complete."""

    def __init__(self, ctx: StageContext) -> None:
        self._ctx = ctx

    async def handle(self, payload: TaskPayload) -> None:
        slug = payload.dedup_key
        category = str(payload.context.get("category", self._ctx.settings.category))
        response = await self._ctx.client.get(payload.url, expect="pdf")

        # Validate PDF magic header; skip if invalid (HTML error page, redirect, etc.)
        if not response.content.startswith(b"%PDF"):
            logger.warning(
                "pdf.invalid",
                slug=slug,
                content_size=len(response.content),
                content_preview=response.content[:50].decode("utf-8", errors="ignore"),
            )
            metrics.s3_uploads_total.labels(artifact="pdf", status="invalid").inc()
            await self._ctx.dedup.mark(slug, TaskKind.DOWNLOAD_PDF)  # Skip this slug
            return

        year = await self._year(slug)
        s3_key = await self._ctx.storage.put_pdf(slug, year, category, response.content)
        metrics.s3_uploads_total.labels(artifact="pdf", status="ok").inc()
        metrics.pdf_bytes_total.inc(len(response.content))
        await self._finalize(slug, category, s3_key)
        await self._index(slug, category, s3_key, year)
        await self._ctx.dedup.mark(slug, TaskKind.DOWNLOAD_PDF)
        logger.info("pdf.done", slug=slug, size=len(response.content))

    async def _year(self, slug: str) -> int | None:
        async with self._ctx.sessions() as session:
            row = await ArticleRepo(session).get_by_slug(slug)
            return row.year if row else None

    async def _finalize(self, slug: str, category: str, s3_key: str) -> None:
        async with self._ctx.sessions() as session:
            await ArticleRepo(session).set_pdf(slug, s3_key=s3_key)
            await CheckpointRepo(session).bump_completed(category)
            await session.commit()

    async def _index(self, slug: str, category: str, s3_pdf_key: str, year: int | None) -> None:
        entry = {"slug": slug, "category": category, "year": year, "s3_pdf_key": s3_pdf_key}
        await self._ctx.storage.append_index(entry, worker_id=self._ctx.worker_id)



