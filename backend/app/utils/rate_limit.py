"""Shared rate limiter.

Uses user-id when a valid Bearer token is present, falls back to client IP.
This prevents a single authenticated user from bypassing per-IP limits via
NAT, and also rate-limits anonymous callers.
"""

from __future__ import annotations

import logging

from fastapi import Request
from slowapi import Limiter

logger = logging.getLogger(__name__)


def _user_or_ip_key(request: Request) -> str:
    auth = request.headers.get("authorization", "")
    if auth.startswith("Bearer "):
        try:
            from app.services.auth_service import decode_token

            uid = decode_token(auth.split(" ", 1)[1])
            if uid:
                return f"user:{uid}"
        except Exception as exc:
            logger.debug("Rate-limit key: token decode failed", exc_info=exc)
    ip = request.headers.get(
        "x-forwarded-for",
        request.headers.get("x-real-ip", request.client.host if request.client else "unknown"),
    )
    if ip and "," in ip:
        ip = ip.split(",")[0].strip()
    return f"ip:{ip}"


limiter = Limiter(key_func=_user_or_ip_key)
