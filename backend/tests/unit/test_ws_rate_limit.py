"""WebSocket handshake rate-limit.

Without the limit, an anon client could open thousands of sockets per
second. These tests pin the 30-per-minute quota and confirm the
sliding-window expiry releases slots over time.
"""

from __future__ import annotations

import time

from app.utils import ws_rate_limit
from app.utils.ws_rate_limit import (
    consume_ws_slot,
    reset_ws_rate_limit,
    ws_client_ip,
)


def test_first_handshake_allowed():
    reset_ws_rate_limit()
    assert consume_ws_slot("1.1.1.1") is True


def test_blocks_after_quota_exhausted():
    reset_ws_rate_limit()
    allowed = sum(consume_ws_slot("2.2.2.2") for _ in range(50))
    # The cap is 30 per window; anything above is blocked.
    assert allowed == 30


def test_quota_per_ip_is_independent():
    reset_ws_rate_limit()
    for _ in range(30):
        assert consume_ws_slot("3.3.3.3") is True
    assert consume_ws_slot("3.3.3.3") is False
    # A different IP still has its full budget.
    assert consume_ws_slot("4.4.4.4") is True


def test_slots_release_after_window(monkeypatch):
    reset_ws_rate_limit()
    real_monotonic = time.monotonic
    fake_now = real_monotonic()

    def _now():
        return fake_now

    monkeypatch.setattr(ws_rate_limit.time, "monotonic", _now)
    for _ in range(30):
        consume_ws_slot("5.5.5.5")
    assert consume_ws_slot("5.5.5.5") is False

    # Jump past the window; bucket should be emptied lazily on next call.
    fake_now += 61
    assert consume_ws_slot("5.5.5.5") is True


def test_ws_client_ip_prefers_xff_first_hop():
    ip = ws_client_ip({"x-forwarded-for": "9.9.9.9, 10.0.0.1"}, "192.168.1.1")
    assert ip == "9.9.9.9"


def test_ws_client_ip_falls_back_to_socket_host():
    assert ws_client_ip({}, "7.7.7.7") == "7.7.7.7"


def test_ws_client_ip_returns_unknown_without_data():
    assert ws_client_ip({}, None) == "unknown"
