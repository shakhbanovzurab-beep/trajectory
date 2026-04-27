"""Verify the rate-limit key derivation distinguishes users from IPs.

A bug here would let an authenticated user share a quota with anonymous
callers from the same NAT, or vice versa — defeating per-user limits.
"""

from __future__ import annotations

from types import SimpleNamespace

import pytest

from app.utils.rate_limit import _user_or_ip_key


def _request(headers: dict[str, str], client_host: str | None = "1.2.3.4"):
    client = SimpleNamespace(host=client_host) if client_host else None
    return SimpleNamespace(headers=headers, client=client)


def test_falls_back_to_client_ip_when_no_auth():
    req = _request(headers={})
    assert _user_or_ip_key(req) == "ip:1.2.3.4"


def test_uses_x_forwarded_for_first_hop():
    req = _request(headers={"x-forwarded-for": "9.9.9.9, 10.0.0.1"})
    assert _user_or_ip_key(req) == "ip:9.9.9.9"


def test_invalid_bearer_falls_back_to_ip():
    req = _request(headers={"authorization": "Bearer not-a-real-jwt"})
    assert _user_or_ip_key(req) == "ip:1.2.3.4"


def test_unknown_when_no_client_and_no_headers():
    req = _request(headers={}, client_host=None)
    assert _user_or_ip_key(req) == "ip:unknown"


@pytest.mark.parametrize("header", ["x-real-ip", "x-forwarded-for"])
def test_proxy_headers_take_precedence_over_client(header: str):
    req = _request(headers={header: "5.5.5.5"})
    assert _user_or_ip_key(req) == "ip:5.5.5.5"
