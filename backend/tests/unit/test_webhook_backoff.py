"""Webhook retry backoff math — deterministic, no network calls."""

from __future__ import annotations

from app.workers.tasks.webhook_tasks import (
    _BACKOFF_CEILING,
    _HARD_4XX,
    _MAX_ATTEMPTS,
    _backoff,
)


def test_first_attempt_uses_initial_backoff():
    assert _backoff(1) == 2.0


def test_backoff_grows_exponentially():
    delays = [_backoff(attempt) for attempt in range(1, 6)]
    # Strictly increasing
    assert all(a < b for a, b in zip(delays, delays[1:]))


def test_backoff_honors_ceiling():
    assert _backoff(100) == _BACKOFF_CEILING


def test_hard_4xx_set_is_frozen():
    assert 400 in _HARD_4XX
    assert 429 not in _HARD_4XX  # 429 is retryable
    assert 408 not in _HARD_4XX  # 408 is retryable


def test_max_attempts_is_bounded():
    assert 1 <= _MAX_ATTEMPTS <= 20
