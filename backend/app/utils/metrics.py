"""Custom Prometheus metrics for the integrations layer.

These live on the default registry, so prometheus-fastapi-instrumentator
(init_prometheus in observability.py) exposes them on /metrics automatically.
Imports are cheap — defining metrics at module-import time is fine and is the
canonical pattern for prometheus_client.
"""

from __future__ import annotations

from prometheus_client import Counter, Gauge, Histogram

# Seconds spent in a single sync pass (full or incremental) per provider.
sync_duration_seconds = Histogram(
    "trajectory_sync_duration_seconds",
    "Wall-clock duration of a calendar sync pass.",
    labelnames=("provider", "sync_type"),  # sync_type: full|incremental|push
    buckets=(0.1, 0.5, 1.0, 2.5, 5.0, 10.0, 30.0, 60.0, 120.0, 300.0),
)

oauth_refresh_failures_total = Counter(
    "trajectory_oauth_refresh_failures_total",
    "OAuth token refresh failures by provider and reason.",
    labelnames=("provider", "reason"),  # reason: network|invalid_grant|rate_limit|other
)

oauth_refresh_success_total = Counter(
    "trajectory_oauth_refresh_success_total",
    "OAuth token refreshes that completed successfully.",
    labelnames=("provider",),
)

webhook_delivery_latency_seconds = Histogram(
    "trajectory_webhook_delivery_latency_seconds",
    "End-to-end webhook delivery latency (enqueue → 2xx response).",
    labelnames=("outcome",),  # outcome: success|retry|dlq
    buckets=(0.05, 0.1, 0.25, 0.5, 1.0, 2.5, 5.0, 10.0, 30.0, 60.0),
)

dlq_size = Gauge(
    "trajectory_dlq_size",
    "Number of jobs currently sitting in the dead-letter queue.",
    labelnames=("source",),  # source: webhook|calendar_sync|notifications
)

rate_limit_remaining = Gauge(
    "trajectory_rate_limit_remaining",
    "Remaining request budget for the current window against an external API.",
    labelnames=("provider",),
)

external_api_errors_total = Counter(
    "trajectory_external_api_errors_total",
    "External-API errors bucketed by provider/operation/HTTP status.",
    labelnames=("provider", "operation", "status"),
)
