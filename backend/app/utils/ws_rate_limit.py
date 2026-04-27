"""In-memory per-IP rate limit for WebSocket handshakes.

slowapi's ``@limiter.limit`` only hooks into FastAPI request handlers —
WebSocket endpoints bypass it. Without this gate, an unauthenticated
client could open thousands of sockets per second and exhaust the pool
before the first auth message. The bucket is process-local and capped,
so a multi-worker deploy effectively multiplies the limit by worker
count; that's acceptable given our small worker count.
"""

from __future__ import annotations

import time
from collections import defaultdict, deque

_BUCKETS: dict[str, deque[float]] = defaultdict(deque)

_MAX_HANDSHAKES_PER_WINDOW = 30
_WINDOW_SECONDS = 60.0


def consume_ws_slot(ip: str) -> bool:
    """True if the caller may proceed with the handshake, False if it
    blew past the quota and should be closed immediately."""
    now = time.monotonic()
    cutoff = now - _WINDOW_SECONDS
    bucket = _BUCKETS[ip]

    while bucket and bucket[0] < cutoff:
        bucket.popleft()

    if len(bucket) >= _MAX_HANDSHAKES_PER_WINDOW:
        return False

    bucket.append(now)
    return True


def reset_ws_rate_limit() -> None:
    """Clear all in-memory buckets. Only used by tests."""
    _BUCKETS.clear()


def ws_client_ip(headers: dict[str, str], client_host: str | None) -> str:
    """Extract the best available remote identity for rate-limit keying."""
    xff = headers.get("x-forwarded-for", "")
    if xff:
        return xff.split(",")[0].strip() or "unknown"
    real = headers.get("x-real-ip", "")
    if real:
        return real.strip()
    return client_host or "unknown"
