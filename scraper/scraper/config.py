"""Layered configuration: ``config/scraper.yaml`` defaults overlaid by ``SCRAPER_*`` env vars.

YAML supplies non-secret tunables and ships in the image; environment variables
supply secrets and per-deployment overrides and always win over the YAML.
"""

from __future__ import annotations

import functools
from pathlib import Path
from typing import Any

import yaml
from pydantic import BaseModel, Field
from pydantic_settings import (
    BaseSettings,
    InitSettingsSource,
    PydanticBaseSettingsSource,
    SettingsConfigDict,
)

_YAML_PATH = Path(__file__).resolve().parent.parent / "config" / "scraper.yaml"


class HttpSettings(BaseModel):
    """Anti-bot HTTP client tunables."""

    base_delay_ms: int = 800
    jitter_ms: int = 600
    max_delay_ms: int = 120000
    timeout_s: float = 30.0
    max_retries: int = 5
    backoff_base_s: float = 2.0
    backoff_max_s: float = 120.0
    per_domain_concurrency: int = 4
    flaresolverr_url: str = "http://flaresolverr:8191"
    flaresolverr_after_blocks: int = 2
    session_max_requests: int = 60
    block_statuses: list[int] = Field(default_factory=lambda: [403, 429, 503])
    # Minimum cooldown after a block, multiplied by the consecutive-block streak.
    # E.g. floor=15 → first block waits 15s, second 30s, third 45s, capped by max_delay_ms.
    cooldown_floor_s_after_block: float = 15.0


class StorageSettings(BaseModel):
    """S3 object-layout prefixes and target bucket."""

    bucket: str = "scientific-articles-trajectory"
    pdf_prefix: str = "pdf"
    fulltext_prefix: str = "fulltext"
    metadata_prefix: str = "metadata"
    index_prefix: str = "index"


class QueueSettings(BaseModel):
    """Redis Streams queue tunables."""

    consumer_group: str = "scrapers"
    reclaim_idle_ms: int = 600000
    reclaim_interval_s: int = 120
    block_ms: int = 5000


class Settings(BaseSettings):
    """Root settings object. Built by :func:`load_settings`."""

    model_config = SettingsConfigDict(
        env_prefix="SCRAPER_",
        env_file=".env",
        env_file_encoding="utf-8",
        env_nested_delimiter="__",
        extra="ignore",
    )

    # Connections / secrets — env only.
    database_url: str = ""
    redis_url: str = "redis://redis:6379/1"
    yc_ca_file: str = ""
    s3_endpoint_url: str = ""
    s3_access_key: str = ""
    s3_secret_key: str = ""
    s3_region: str = "ru-1"
    proxies: list[str] = Field(default_factory=list)

    # Runtime / observability.
    environment: str = "production"
    log_level: str = "INFO"
    log_format: str = "json"
    metrics_port: int = 9100
    worker_concurrency: int = 8

    # Crawl target.
    base_url: str = "https://cyberleninka.ru"
    category: str = "civil-engineering"
    max_category_pages: int = 3015
    vak_only: bool = True   # skip articles without the ``ВАК`` badge

    # Nested groups — hydrated from YAML, then env-overridden.
    http: HttpSettings = Field(default_factory=HttpSettings)
    storage: StorageSettings = Field(default_factory=StorageSettings)
    queue: QueueSettings = Field(default_factory=QueueSettings)

    @classmethod
    def settings_customise_sources(
        cls,
        settings_cls: type[BaseSettings],
        init_settings: PydanticBaseSettingsSource,
        env_settings: PydanticBaseSettingsSource,
        dotenv_settings: PydanticBaseSettingsSource,
        file_secret_settings: PydanticBaseSettingsSource,
    ) -> tuple[PydanticBaseSettingsSource, ...]:
        """Order: init args > env > .env > YAML > file secrets."""
        yaml_source = InitSettingsSource(settings_cls, init_kwargs=_read_yaml())
        return (init_settings, env_settings, dotenv_settings, yaml_source, file_secret_settings)


def _read_yaml() -> dict[str, Any]:
    """Return the YAML defaults, or an empty mapping when the file is absent."""
    if not _YAML_PATH.exists():
        return {}
    with _YAML_PATH.open(encoding="utf-8") as handle:
        return yaml.safe_load(handle) or {}


@functools.lru_cache(maxsize=1)
def load_settings() -> Settings:
    """Build the process-wide :class:`Settings`, caching the result."""
    return Settings()
