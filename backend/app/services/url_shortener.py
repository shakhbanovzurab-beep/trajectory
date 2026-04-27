"""Yandex clck.ru URL shortener integration."""
import logging

import httpx

logger = logging.getLogger(__name__)

_ENDPOINT = "https://clck.ru/--"


def shorten(url: str) -> str:
    """Return a clck.ru short URL. Falls back to the original URL on any error."""
    try:
        resp = httpx.get(_ENDPOINT, params={"url": url}, timeout=5)
        shortened = resp.text.strip()
        if resp.status_code == 200 and shortened.startswith("https://clck.ru/"):
            return shortened
        logger.warning("clck.ru unexpected response: %s", resp.text[:100])
    except httpx.HTTPError as exc:
        logger.warning("clck.ru request failed: %s", exc)
    return url
