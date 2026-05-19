"""Pydantic v2 data models. Pure leaf module — no I/O imports."""

from scraper.models.article import Article, ArticleMetadata, AuthorRef, Reference
from scraper.models.crawl import DiscoveryResult
from scraper.models.task import TaskPayload, TaskResult

__all__ = [
    "Article",
    "ArticleMetadata",
    "AuthorRef",
    "DiscoveryResult",
    "Reference",
    "TaskPayload",
    "TaskResult",
]
