"""Fulltext stage: extract body + references, upload to S3, hand off to PDF stage."""

from __future__ import annotations

import hashlib

from scraper.db.repositories import ArticleRepo
from scraper.enums import TaskKind
from scraper.logging_setup import get_logger
from scraper.models.task import TaskPayload
from scraper.observability.metrics import metrics
from scraper.parsing import Extractor
from scraper.pipeline.context import StageContext

logger = get_logger(__name__)


class FulltextStage:
    """Refetch the article HTML, persist fulltext + refs, queue the PDF download."""

    def __init__(self, ctx: StageContext) -> None:
        self._ctx = ctx

    async def handle(self, payload: TaskPayload) -> None:
        slug = payload.dedup_key
        category = str(payload.context.get("category", self._ctx.settings.category))
        response = await self._ctx.client.get(payload.url, expect="html")
        body, references = Extractor.extract_fulltext(response.text)
        s3_key = await self._ctx.storage.put_fulltext(slug, category, body)
        metrics.s3_uploads_total.labels(artifact="fulltext", status="ok").inc()
        content_hash = hashlib.sha256(body.encode("utf-8")).hexdigest() if body else ""
        await self._persist(slug, s3_key, content_hash, [r.model_dump() for r in references])
        await self._ctx.dedup.mark(slug, TaskKind.EXTRACT_FULLTEXT, content_hash or None)
        await self._enqueue_pdf(payload, slug, category)
        logger.info("fulltext.done", slug=slug, body=len(body), refs=len(references))

    async def _persist(
        self, slug: str, s3_key: str, content_hash: str, references: list[dict]
    ) -> None:
        async with self._ctx.sessions() as session:
            await ArticleRepo(session).set_fulltext(
                slug, s3_key=s3_key, content_hash=content_hash, references_payload=references
            )
            await session.commit()

    async def _enqueue_pdf(self, parent: TaskPayload, slug: str, category: str) -> None:
        pdf_url = parent.url.rstrip("/") + "/pdf"
        await self._ctx.queue.enqueue(
            TaskPayload.build(
                kind=TaskKind.DOWNLOAD_PDF,
                dedup_key=slug,
                url=pdf_url,
                parent_task_id=parent.task_id,
                context={"category": category, "slug": slug},
            )
        )
