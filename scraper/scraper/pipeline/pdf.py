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
        # cyberleninka guards ``/article/n/<slug>/pdf`` with a cookie check —
        # only real browsers that just rendered the article HTML page get a
        # binary PDF; raw httpx requests get an HTML challenge page. We solve
        # the article URL via FlareSolverr (real browser), inherit its cookies
        # + UA, and replay ``/pdf`` with them.
        article_url = payload.url[:-len("/pdf")] if payload.url.endswith("/pdf") else payload.url
        response = await self._ctx.client.get(
            payload.url, expect="pdf", referer=article_url, warmup_url=article_url,
        )
        if not response.content.startswith(b"%PDF"):
            metrics.s3_uploads_total.labels(artifact="pdf", status="invalid").inc()
            raise RuntimeError(f"pdf.invalid leaked past client soft-block check: {payload.url}")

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



