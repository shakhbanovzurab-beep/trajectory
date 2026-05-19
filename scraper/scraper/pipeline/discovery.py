"""Discovery stage: turn a category page into per-article metadata tasks."""

from __future__ import annotations

from urllib.parse import urljoin

from scraper.enums import TaskKind
from scraper.logging_setup import get_logger
from scraper.models.task import TaskPayload
from scraper.observability.metrics import metrics
from scraper.parsing import extract_article_slugs, has_next_page
from scraper.pipeline.context import StageContext

logger = get_logger(__name__)


class CategoryCrawler:
    """Fetch one category page, enqueue per-article tasks, advance the checkpoint."""

    def __init__(self, ctx: StageContext) -> None:
        self._ctx = ctx

    async def handle(self, payload: TaskPayload) -> None:
        page = int(payload.context.get("page", 1))
        category = str(payload.context.get("category", self._ctx.settings.category))
        response = await self._ctx.client.get(payload.url, expect="html")
        slugs = extract_article_slugs(response.text)
        await self._emit_articles(category, slugs)
        await self._ctx.checkpoints.advance(category, page, discovered_delta=len(slugs))
        await self._maybe_enqueue_next(category, page, response.text)
        metrics.pages_crawled_total.labels(category=category).inc()
        logger.info("discovery.page.done", category=category, page=page, slugs=len(slugs))

    async def _emit_articles(self, category: str, slugs: list[str]) -> None:
        for slug in slugs:
            if await self._ctx.dedup.seen(slug, TaskKind.EXTRACT_METADATA):
                continue
            await self._ctx.queue.enqueue(
                TaskPayload.build(
                    kind=TaskKind.EXTRACT_METADATA,
                    dedup_key=slug,
                    url=urljoin(self._ctx.settings.base_url, f"/article/n/{slug}"),
                    context={"category": category, "slug": slug},
                )
            )

    async def _maybe_enqueue_next(self, category: str, page: int, html: str) -> None:
        if page >= self._ctx.settings.max_category_pages:
            return
        if not has_next_page(html, page):
            return
        next_page = page + 1
        await self._ctx.queue.enqueue(
            TaskPayload.build(
                kind=TaskKind.DISCOVER_PAGE,
                dedup_key=f"{category}:{next_page}",
                url=_next_url(self._ctx.settings.base_url, category, next_page),
                context={"category": category, "page": next_page},
            )
        )


def _next_url(base_url: str, category: str, page: int) -> str:
    return f"{base_url.rstrip('/')}/article/c/{category}/{page}"
