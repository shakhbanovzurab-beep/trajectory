"""User-Agent and header fingerprint pools — coherent, plausible browser identities."""

from __future__ import annotations

import secrets

# Realistic UAs of recent stable Chrome/Firefox releases. Curated so the matching
# Sec-CH-UA headers produced by :class:`HeaderFingerprintFactory` stay coherent.
_USER_AGENTS: tuple[str, ...] = (
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/127.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/128.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Macintosh; Intel Mac OS X 13_6_8) AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/127.0.0.0 Safari/537.36",
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/127.0.0.0 Safari/537.36",
    "Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:128.0) Gecko/20100101 Firefox/128.0",
    "Mozilla/5.0 (X11; Linux x86_64; rv:128.0) Gecko/20100101 Firefox/128.0",
)

_ACCEPT_LANGS: tuple[str, ...] = (
    "ru,en-US;q=0.8,en;q=0.6",
    "ru-RU,ru;q=0.9,en-US;q=0.7,en;q=0.5",
    "en-US,en;q=0.9,ru;q=0.7",
)


class UserAgentPool:
    """Cryptographically-random User-Agent picker."""

    def pick(self) -> str:
        """Return one User-Agent at random (uniform)."""
        return secrets.choice(_USER_AGENTS)


class HeaderFingerprintFactory:
    """Build a coherent header set for a given User-Agent."""

    def build(self, ua: str, *, referer: str | None = None) -> dict[str, str]:
        """Return a dict of headers compatible with ``ua``.

        When ``referer`` is provided we flip the navigation hints so the request
        looks like an in-tab click on the previous page (``sec-fetch-site:
        same-origin``) instead of a cold-load — that pattern is what an
        anti-bot expects from a real browser opening ``/pdf`` from an article.
        """
        is_chrome = "Chrome/" in ua and "Firefox" not in ua
        headers = {
            "User-Agent": ua,
            "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
            "Accept-Language": secrets.choice(_ACCEPT_LANGS),
            "Accept-Encoding": "gzip, deflate",
            "Cache-Control": "no-cache",
            "Pragma": "no-cache",
            "Upgrade-Insecure-Requests": "1",
        }
        if referer:
            headers["Referer"] = referer
        if is_chrome:
            headers.update(_chrome_client_hints(ua, has_referer=bool(referer)))
        return headers


def _chrome_client_hints(ua: str, *, has_referer: bool) -> dict[str, str]:
    """Sec-CH-UA hints that match a Chromium User-Agent."""
    version = _major_chrome_version(ua)
    brand = _ch_ua_brand(version)
    platform = _platform_from_ua(ua)
    return {
        "sec-ch-ua": brand,
        "sec-ch-ua-mobile": "?0",
        "sec-ch-ua-platform": f'"{platform}"',
        "sec-fetch-dest": "document",
        "sec-fetch-mode": "navigate",
        "sec-fetch-site": "same-origin" if has_referer else "none",
        "sec-fetch-user": "?1",
    }


def _ch_ua_brand(version: str) -> str:
    """Assemble the ``sec-ch-ua`` brand list — three (brand, version) pairs."""
    pairs = (("Not)A;Brand", "99"), ("Google Chrome", version), ("Chromium", version))
    return ", ".join(f'"{name}";v="{ver}"' for name, ver in pairs)


def _major_chrome_version(ua: str) -> str:
    """Extract the major Chrome version from ``ua`` (best-effort)."""
    needle = "Chrome/"
    idx = ua.find(needle)
    if idx < 0:
        return "127"
    rest = ua[idx + len(needle):]
    return rest.split(".", 1)[0] or "127"


def _platform_from_ua(ua: str) -> str:
    if "Windows" in ua:
        return "Windows"
    if "Macintosh" in ua:
        return "macOS"
    return "Linux"
