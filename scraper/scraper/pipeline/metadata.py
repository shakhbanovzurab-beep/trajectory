"""Metadata stage: parse the article page and persist the metadata record."""

from __future__ import annotations

from scraper.db.repositories import ArticleRepo
from scraper.enums import TaskKind
from scraper.logging_setup import get_logger
from scraper.models.task import TaskPayload
from scraper.observability.metrics import metrics
from scraper.parsing import Extractor
from scraper.pipeline.context import StageContext

logger = get_logger(__name__)


class MetadataStage:
    """Fetch the article HTML, run :class:`Extractor`, persist, hand off to fulltext."""

    def __init__(self, ctx: StageContext) -> None:
        self._ctx = ctx

    async def handle(self, payload: TaskPayload) -> None:
        slug = payload.dedup_key
        category = str(payload.context.get("category", self._ctx.settings.category))
        response = await self._ctx.client.get(payload.url, expect="html")
        meta = Extractor.extract_metadata(
            response.text, slug=slug, article_url=payload.url, category=category
        )
        if self._ctx.settings.vak_only and not meta.is_vak:
            metrics.filtered_total.labels(reason="non_vak").inc()
            await self._ctx.dedup.mark(slug, TaskKind.EXTRACT_METADATA)
            logger.info("metadata.skipped.non_vak", slug=slug, title=meta.title[:60])
            return
        s3_key = await self._ctx.storage.put_metadata(meta)
        metrics.s3_uploads_total.labels(artifact="metadata", status="ok").inc()
        await self._persist(meta, category, s3_key)
        await self._ctx.dedup.mark(slug, TaskKind.EXTRACT_METADATA)
        await self._enqueue_fulltext(payload, slug, category)
        logger.info("metadata.done", slug=slug, is_vak=meta.is_vak, title=meta.title[:60])

    async def _persist(self, meta, category: str, s3_key: str) -> None:
        async with self._ctx.sessions() as session:
            repo = ArticleRepo(session)
            await repo.upsert_metadata(meta, category)
            await repo.set_metadata_s3(meta.slug, s3_key)
            await session.commit()

    async def _enqueue_fulltext(self, parent: TaskPayload, slug: str, category: str) -> None:
        await self._ctx.queue.enqueue(
            TaskPayload.build(
                kind=TaskKind.EXTRACT_FULLTEXT,
                dedup_key=slug,
                url=parent.url,
                parent_task_id=parent.task_id,
                context={"category": category, "slug": slug},
            )
        )
