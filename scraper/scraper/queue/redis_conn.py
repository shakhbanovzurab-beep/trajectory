"""Redis async client factory. Mirrors the backend's ``build_redis_settings`` pattern."""

from __future__ import annotations

from urllib.parse import unquote, urlparse

import redis.asyncio as redis

from scraper.config import load_settings


def build_client() -> redis.Redis:
    """Return a process-wide async Redis client.

    Honors ``rediss://`` for managed TLS endpoints and an optional CA bundle —
    the same conventions used by the existing backend's ARQ pool.
    """
    settings = load_settings()
    parsed = urlparse(settings.redis_url)
    kwargs: dict[str, object] = {
        "decode_responses": False,
        "socket_connect_timeout": 10,
        "socket_keepalive": True,
    }
    # ``rediss://`` already triggers TLS in redis-py; passing ssl=True breaks
    # init. Only attach the CA bundle when the user provided one.
    if parsed.scheme == "rediss" and settings.yc_ca_file:
        kwargs["ssl_ca_certs"] = settings.yc_ca_file
    if parsed.password:
        # urlparse does not percent-decode the password.
        kwargs["password"] = unquote(parsed.password)
    return redis.from_url(settings.redis_url, **kwargs)
