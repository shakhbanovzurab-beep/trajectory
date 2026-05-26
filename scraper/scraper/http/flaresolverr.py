"""FlareSolverr fallback — solves Cloudflare challenges and returns the rendered HTML."""

from __future__ import annotations

from dataclasses import dataclass, field
from typing import Any

import httpx

from scraper.exceptions import FetchError


@dataclass
class SolveResult:
    """Full solution payload returned by FlareSolverr.

    ``cookies`` and ``user_agent`` let the caller replay the visit on a
    plain httpx client — useful for endpoints (e.g. ``/pdf`` on
    cyberleninka) that gate binary downloads on a cookie set during a
    prior HTML page load.
    """

    status: int
    html: str
    cookies: list[dict[str, Any]] = field(default_factory=list)
    user_agent: str = ""


class FlareSolverrClient:
    """Thin wrapper over the FlareSolverr v1 ``request.get`` endpoint."""

    def __init__(self, base_url: str, *, timeout_s: float = 60.0) -> None:
        self._endpoint = base_url.rstrip("/") + "/v1"
        self._timeout_s = timeout_s

    async def get(self, url: str) -> tuple[int, str]:
        """Return ``(status, html)`` as observed by the headless solver."""
        result = await self.solve(url)
        return result.status, result.html

    async def solve(self, url: str) -> SolveResult:
        """Full solve: status, body, cookies set on response, and the UA used."""
        payload: dict[str, Any] = {"cmd": "request.get", "url": url, "maxTimeout": int(self._timeout_s * 1000)}
        try:
            async with httpx.AsyncClient(timeout=self._timeout_s) as client:
                response = await client.post(self._endpoint, json=payload)
        except httpx.HTTPError as exc:
            raise FetchError(f"FlareSolverr transport: {exc}") from exc
        return _parse_solution(response)


def _parse_solution(response: httpx.Response) -> SolveResult:
    try:
        body = response.json()
    except ValueError as exc:
        raise FetchError(f"FlareSolverr non-JSON response: {response.text[:200]}") from exc
    if body.get("status") != "ok":
        raise FetchError(f"FlareSolverr error: {body.get('message') or body}")
    solution = body.get("solution") or {}
    return SolveResult(
        status=int(solution.get("status") or 0),
        html=str(solution.get("response") or ""),
        cookies=list(solution.get("cookies") or []),
        user_agent=str(solution.get("userAgent") or ""),
    )
