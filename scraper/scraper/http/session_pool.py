"""Rotating ``httpx.AsyncClient`` sessions — each has its own cookie jar."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass

import httpx


@dataclass
class Session:
    """One httpx client + a request counter used to decide when to retire it."""

    client: httpx.AsyncClient
    proxy_url: str | None
    used: int = 0


class SessionPool:
    """Manages a small bag of clients; retires them after N requests or on blocks."""

    def __init__(self, *, max_requests: int, timeout_s: float) -> None:
        self._max_requests = max_requests
        self._timeout_s = timeout_s
        self._sessions: list[Session] = []
        self._lock = asyncio.Lock()

    async def acquire(self, proxy_url: str | None) -> Session:
        """Reuse the first matching idle session, or build a fresh one."""
        async with self._lock:
            for session in self._sessions:
                if session.proxy_url == proxy_url and session.used < self._max_requests:
                    session.used += 1
                    return session
            session = self._build(proxy_url)
            self._sessions.append(session)
            return session

    async def retire(self, session: Session) -> None:
        """Force a session out of rotation (call after a block or expiry)."""
        async with self._lock:
            if session in self._sessions:
                self._sessions.remove(session)
        await session.client.aclose()

    async def aclose(self) -> None:
        """Close every session — call on shutdown."""
        async with self._lock:
            sessions, self._sessions = self._sessions, []
        for session in sessions:
            await session.client.aclose()

    def _build(self, proxy_url: str | None) -> Session:
        kwargs: dict[str, object] = {
            "timeout": self._timeout_s,
            "follow_redirects": True,
            "http2": False,
        }
        if proxy_url:
            kwargs["proxy"] = proxy_url
        return Session(client=httpx.AsyncClient(**kwargs), proxy_url=proxy_url, used=1)
