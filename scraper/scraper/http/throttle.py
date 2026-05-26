"""Per-domain adaptive throttle + concurrency limiter."""

from __future__ import annotations

import asyncio
import secrets
import time
from contextlib import asynccontextmanager
from typing import AsyncIterator


class AdaptiveThrottler:
    """Polite delay between requests; widens on blocks, narrows on sustained success."""

    def __init__(self, *, base_ms: int, jitter_ms: int, max_ms: int = 120000) -> None:
        self._base_ms = base_ms
        self._jitter_ms = jitter_ms
        self._max_ms = max_ms
        self._current: dict[str, float] = {}        # current delay per domain (ms)
        self._next_allowed: dict[str, float] = {}   # monotonic timestamp per domain
        self._lock = asyncio.Lock()

    async def wait(self, domain: str) -> None:
        """Block until the next request to ``domain`` is permitted."""
        async with self._lock:
            now = time.monotonic()
            allowed = self._next_allowed.get(domain, 0.0)
            delay_ms = self._current.get(domain, float(self._base_ms))
            jitter = secrets.randbelow(max(self._jitter_ms, 1))
            wait_ms = max(0.0, (allowed - now) * 1000.0) + jitter
            self._next_allowed[domain] = now + (delay_ms + jitter) / 1000.0
        if wait_ms > 0:
            await asyncio.sleep(wait_ms / 1000.0)

    def record(self, domain: str, status: int, *, block_statuses: tuple[int, ...]) -> None:
        """Adjust the per-domain delay based on the last response status."""
        current = self._current.get(domain, float(self._base_ms))
        if status in block_statuses:
            self._current[domain] = min(self._max_ms, max(self._base_ms * 2, current * 2))
        elif 200 <= status < 300:
            self._current[domain] = max(float(self._base_ms), current * 0.9)

    async def apply_cooldown(self, domain: str, seconds: float) -> None:
        """Hold off any further requests to ``domain`` for at least ``seconds``.

        Used when a server sends ``Retry-After`` or we choose to back off hard
        after consecutive blocks. Stacks with the per-domain ``_current`` delay
        and is capped at ``_max_ms`` to bound worst-case stalls.
        """
        if seconds <= 0:
            return
        bumped_ms = min(self._max_ms, seconds * 1000.0)
        async with self._lock:
            now = time.monotonic()
            target = now + bumped_ms / 1000.0
            current_next = self._next_allowed.get(domain, 0.0)
            self._next_allowed[domain] = max(current_next, target)

    def current_delay(self, domain: str) -> float:
        """Current delay for ``domain`` in seconds — exposed for metrics."""
        return self._current.get(domain, float(self._base_ms)) / 1000.0


class DomainConcurrencyLimiter:
    """``asyncio.Semaphore`` per host capping in-flight requests."""

    def __init__(self, per_domain: int) -> None:
        self._per_domain = per_domain
        self._semaphores: dict[str, asyncio.Semaphore] = {}

    @asynccontextmanager
    async def slot(self, domain: str) -> AsyncIterator[None]:
        """Async context manager that acquires a slot for ``domain``."""
        sem = self._semaphores.setdefault(domain, asyncio.Semaphore(self._per_domain))
        async with sem:
            yield
