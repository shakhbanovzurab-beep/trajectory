"""Exception hierarchy. Leaf module — no imports from the package."""

from __future__ import annotations


class ScraperError(Exception):
    """Base class for every error raised inside the scraper."""


class FetchError(ScraperError):
    """An HTTP request failed in a way that may be worth retrying."""


class BlockedError(FetchError):
    """The target responded with an anti-bot block (403/503/CAPTCHA)."""


class NotFoundError(FetchError):
    """The target returned 404 — the resource does not exist; do not retry."""


class ParseError(ScraperError):
    """HTML could not be parsed into the expected structure."""


class StorageError(ScraperError):
    """An S3 operation failed."""


class QueueError(ScraperError):
    """A Redis queue operation failed."""
