"""Seed discovery, own run lifecycle. Used by the ``scraper seed`` CLI command."""

from __future__ import annotations

from scraper.config import Settings
from scraper.core.checkpoint import CheckpointManager
from scraper.enums import TaskKind
from scraper.logging_setup import get_logger
from scraper.models.task import TaskPayload
from scraper.queue import QueueManager

logger = get_logger(__name__)


def category_url(base_url: str, category: str, page: int) -> str:
    """Compose ``/article/c/{category}[/{page>1}]`` URL — first page has no number."""
    base = f"{base_url.rstrip('/')}/article/c/{category}"
    return base if page <= 1 else f"{base}/{page}"


class Orchestrator:
    """Wraps the discovery seed flow. Stage handlers do the actual crawling."""

    def __init__(self, settings: Settings, queue: QueueManager, checkpoints: CheckpointManager) -> None:
        self._settings = settings
        self._queue = queue
        self._checkpoints = checkpoints

    async def seed(self, *, category: str | None = None, pages: int | None = None) -> int:
        """Enqueue ``pages`` discovery tasks for ``category`` starting after the checkpoint."""
        cat = category or self._settings.category
        await self._queue.ensure_groups()
        start = await self._checkpoints.last_page(cat) + 1
        end = (start + pages) if pages else (self._settings.max_category_pages + 1)
        end = min(end, self._settings.max_category_pages + 1)
        for page in range(start, end):
            await self._queue.enqueue(self._make_payload(cat, page))
        emitted = max(0, end - start)
        logger.info("seed.done", category=cat, start=start, end=end - 1, emitted=emitted)
        return emitted

    def _make_payload(self, category: str, page: int) -> TaskPayload:
        return TaskPayload.build(
            kind=TaskKind.DISCOVER_PAGE,
            dedup_key=f"{category}:{page}",
            url=category_url(self._settings.base_url, category, page),
            context={"category": category, "page": page},
        )
