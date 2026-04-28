"""SSRF guards for user-supplied URLs.

Trajectory stores webhook URLs coming from the user (calendar integrations,
future T-Bank callbacks, Telegram relay). If we fire httpx at those
without checking, an attacker can aim the backend at internal metadata
services or co-located Redis to fetch secrets we'd never knowingly
expose. The helpers in this module reject any URL that resolves to a
loopback, link-local, private, or reserved range — in addition to the
usual scheme and parsing checks.
"""

from __future__ import annotations

import ipaddress
import socket
from urllib.parse import urlparse

_ALLOWED_SCHEMES = frozenset({"http", "https"})


class UnsafeURLError(ValueError):
    """Raised by ``require_safe_url`` when a URL fails any safety gate."""


def is_safe_external_url(url: str) -> bool:
    """Return True if ``url`` looks safe to pass to an outbound HTTP client.

    False for empty input, non-HTTP schemes, malformed URLs, URLs whose
    hostname is an IP literal in a reserved range, and URLs whose
    hostname resolves to any private/loopback/reserved address.
    """
    try:
        require_safe_url(url)
    except UnsafeURLError:
        return False
    return True


def require_safe_url(url: str) -> str:
    """Raise ``UnsafeURLError`` if the URL is unsafe; return it otherwise."""
    if not url or not isinstance(url, str):
        raise UnsafeURLError("empty or non-string url")

    parsed = urlparse(url.strip())
    if parsed.scheme.lower() not in _ALLOWED_SCHEMES:
        raise UnsafeURLError(f"scheme {parsed.scheme!r} not allowed")
    if not parsed.hostname:
        raise UnsafeURLError("no hostname in url")

    host = parsed.hostname
    addresses = _resolve_host(host)
    if not addresses:
        raise UnsafeURLError(f"host {host!r} failed to resolve")

    for addr in addresses:
        try:
            ip = ipaddress.ip_address(addr)
        except ValueError:
            raise UnsafeURLError(f"bad resolved address {addr!r}") from None
        if _is_blocked(ip):
            raise UnsafeURLError(f"host {host!r} resolves to restricted {addr!r}")

    return url


def _resolve_host(host: str) -> list[str]:
    """Return every IPv4/IPv6 address ``host`` resolves to. [] on failure."""
    try:
        infos = socket.getaddrinfo(host, None)
    except socket.gaierror:
        return []
    seen: list[str] = []
    for info in infos:
        addr = info[4][0]
        if addr not in seen:
            seen.append(addr)
    return seen


def _is_blocked(ip: ipaddress._BaseAddress) -> bool:
    """True for any address an outbound webhook must never hit."""
    return (
        ip.is_private
        or ip.is_loopback
        or ip.is_link_local
        or ip.is_multicast
        or ip.is_reserved
        or ip.is_unspecified
    )
