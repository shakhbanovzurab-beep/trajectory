"""Prometheus metric registry. Imported everywhere — pure leaf module."""

from __future__ import annotations

from dataclasses import dataclass

from prometheus_client import CollectorRegistry, Counter, Gauge, Histogram


@dataclass(frozen=True)
class Metrics:
    """Bundle every metric instance the scraper records."""

    registry: CollectorRegistry
    tasks_total: Counter
    task_duration: Histogram
    http_requests_total: Counter
    http_request_duration: Histogram
    http_blocks_total: Counter
    retries_total: Counter
    queue_depth: Gauge
    dlq_total: Counter
    articles_total: Gauge
    pages_crawled_total: Counter
    pdf_bytes_total: Counter
    s3_uploads_total: Counter
    proxy_pool_healthy: Gauge
    throttle_delay_seconds: Gauge
    parse_failures_total: Counter
    filtered_total: Counter
    worker_active_tasks: Gauge


def _build() -> Metrics:
    """Construct every metric on a fresh registry."""
    registry = CollectorRegistry()
    return Metrics(
        registry=registry,
        tasks_total=Counter(
            "scraper_tasks_total", "Tasks processed", ["kind", "status"], registry=registry,
        ),
        task_duration=Histogram(
            "scraper_task_duration_seconds", "Task duration", ["kind"], registry=registry,
        ),
        http_requests_total=Counter(
            "scraper_http_requests_total", "HTTP requests",
            ["domain", "status", "via_flaresolverr"], registry=registry,
        ),
        http_request_duration=Histogram(
            "scraper_http_request_duration_seconds", "HTTP request duration",
            ["domain"], registry=registry,
        ),
        http_blocks_total=Counter(
            "scraper_http_blocks_total", "Anti-bot blocks", ["domain"], registry=registry,
        ),
        retries_total=Counter(
            "scraper_retries_total", "Retries", ["kind"], registry=registry,
        ),
        queue_depth=Gauge(
            "scraper_queue_depth", "Approximate queue depth", ["stream"], registry=registry,
        ),
        dlq_total=Counter(
            "scraper_dlq_total", "Tasks pushed to DLQ", ["kind"], registry=registry,
        ),
        articles_total=Gauge(
            "scraper_articles_total", "Articles in each status", ["status"], registry=registry,
        ),
        pages_crawled_total=Counter(
            "scraper_pages_crawled_total", "Category pages crawled",
            ["category"], registry=registry,
        ),
        pdf_bytes_total=Counter(
            "scraper_pdf_bytes_total", "Bytes of PDF written to S3", registry=registry,
        ),
        s3_uploads_total=Counter(
            "scraper_s3_uploads_total", "S3 uploads",
            ["artifact", "status"], registry=registry,
        ),
        proxy_pool_healthy=Gauge(
            "scraper_proxy_pool_healthy", "Healthy proxies", registry=registry,
        ),
        throttle_delay_seconds=Gauge(
            "scraper_throttle_delay_seconds", "Per-domain delay",
            ["domain"], registry=registry,
        ),
        parse_failures_total=Counter(
            "scraper_parse_failures_total", "Parse failures",
            ["stage", "reason"], registry=registry,
        ),
        filtered_total=Counter(
            "scraper_filtered_total", "Articles skipped by a filter",
            ["reason"], registry=registry,
        ),
        worker_active_tasks=Gauge(
            "scraper_worker_active_tasks", "In-flight tasks per worker process",
            registry=registry,
        ),
    )


metrics = _build()
