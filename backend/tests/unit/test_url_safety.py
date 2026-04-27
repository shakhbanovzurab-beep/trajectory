"""SSRF guard: reject URLs that resolve to internal addresses.

Regressing any of these checks re-opens the cloud-metadata / internal
Redis class of attacks on our webhook delivery paths.
"""

from __future__ import annotations

import pytest

from app.utils import url_safety
from app.utils.url_safety import (
    UnsafeURLError,
    is_safe_external_url,
    require_safe_url,
)


@pytest.mark.parametrize("url", [
    "https://example.com/hook",
    "http://api.example.org/ingest",
])
def test_accepts_public_https_and_http(url, monkeypatch):
    monkeypatch.setattr(url_safety, "_resolve_host", lambda _h: ["93.184.216.34"])
    assert is_safe_external_url(url) is True


@pytest.mark.parametrize("url", [
    "ftp://files.example.com/",
    "file:///etc/passwd",
    "gopher://localhost/",
    "javascript:alert(1)",
])
def test_rejects_non_http_schemes(url):
    with pytest.raises(UnsafeURLError):
        require_safe_url(url)


@pytest.mark.parametrize("addr", [
    "127.0.0.1",       # loopback
    "0.0.0.0",         # nosec B104 - asserting SSRF guard rejects this
    "10.0.0.5",        # private
    "172.16.0.42",     # private
    "192.168.1.1",     # private
    "169.254.169.254", # AWS metadata, link-local
    "::1",             # IPv6 loopback
    "fc00::1",         # IPv6 ULA / private
    "fe80::1",         # IPv6 link-local
])
def test_rejects_internal_resolutions(addr, monkeypatch):
    monkeypatch.setattr(url_safety, "_resolve_host", lambda _h: [addr])
    with pytest.raises(UnsafeURLError):
        require_safe_url("https://evil.example.com/hook")


def test_rejects_unresolvable_host(monkeypatch):
    monkeypatch.setattr(url_safety, "_resolve_host", lambda _h: [])
    with pytest.raises(UnsafeURLError):
        require_safe_url("https://no-such-host.test/")


def test_rejects_empty_string():
    with pytest.raises(UnsafeURLError):
        require_safe_url("")


def test_is_safe_external_url_returns_bool_for_bad_input():
    # Sanity: helper must not raise on arbitrary garbage.
    assert is_safe_external_url("") is False
    assert is_safe_external_url("not a url") is False
