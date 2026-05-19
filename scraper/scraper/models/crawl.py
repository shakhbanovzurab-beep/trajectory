"""Discovery / pagination models. Leaf — no I/O imports."""

from __future__ import annotations

from pydantic import BaseModel, Field


class DiscoveryResult(BaseModel):
    """What :class:`CategoryCrawler` produces from one category page."""

    category: str
    page: int
    slugs: list[str] = Field(default_factory=list)
    has_next: bool
