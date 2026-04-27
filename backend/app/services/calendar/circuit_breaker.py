"""Per-provider circuit breakers — shed load on repeated external failures.

Backed by pybreaker. One breaker per provider (module-level singletons).
Callers wrap external calls in ``breaker.call_async(coro)`` (pybreaker
supports awaitables directly via ``call``). On open, we fail fast with
``CircuitOpenError`` so workers don't blow through quota or hold handles.
"""

from __future__ import annotations

import logging
from typing import Awaitable, Callable, TypeVar

import pybreaker

logger = logging.getLogger(__name__)

T = TypeVar("T")

# 5 failures in 60s → open for 5 minutes, then half-open probe.
_BREAKERS: dict[str, pybreaker.CircuitBreaker] = {
    "google": pybreaker.CircuitBreaker(fail_max=5, reset_timeout=300),
    "microsoft": pybreaker.CircuitBreaker(fail_max=5, reset_timeout=300),
    "caldav": pybreaker.CircuitBreaker(fail_max=3, reset_timeout=180),
}


class CircuitOpenError(Exception):
    """Circuit is tripped; caller should back off and retry later."""


def get_breaker(provider: str) -> pybreaker.CircuitBreaker:
    breaker = _BREAKERS.get(provider)
    if breaker is None:
        raise KeyError(f"No breaker registered for provider={provider!r}")
    return breaker


async def guarded_call(
    provider: str, fn: Callable[[], Awaitable[T]],
) -> T:
    """Invoke ``fn`` through the provider's breaker. Maps trips to our error."""
    breaker = get_breaker(provider)
    try:
        return await breaker.call_async(fn)
    except pybreaker.CircuitBreakerError as exc:
        logger.info("Circuit open for provider=%s: %s", provider, exc)
        raise CircuitOpenError(str(exc)) from exc
