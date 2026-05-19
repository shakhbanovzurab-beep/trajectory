"""FlareSolverr fallback — solves Cloudflare challenges and returns the rendered HTML."""

from __future__ import annotations

from typing import Any

import httpx

from scraper.exceptions import FetchError


class FlareSolverrClient:
    """Thin wrapper over the FlareSolverr v1 ``request.get`` endpoint."""

    def __init__(self, base_url: str, *, timeout_s: float = 60.0) -> None:
        self._endpoint = base_url.rstrip("/") + "/v1"
        self._timeout_s = timeout_s

    async def get(self, url: str) -> tuple[int, str]:
        """Return ``(status, html)`` as observed by the headless solver."""
        payload: dict[str, Any] = {"cmd": "request.get", "url": url, "maxTimeout": int(self._timeout_s * 1000)}
        try:
            async with httpx.AsyncClient(timeout=self._timeout_s) as client:
                response = await client.post(self._endpoint, json=payload)
        except httpx.HTTPError as exc:
            raise FetchError(f"FlareSolverr transport: {exc}") from exc
        return _parse(response)


def _parse(response: httpx.Response) -> tuple[int, str]:
    try:
        body = response.json()
    except ValueError as exc:
        raise FetchError(f"FlareSolverr non-JSON response: {response.text[:200]}") from exc
    if body.get("status") != "ok":
        raise FetchError(f"FlareSolverr error: {body.get('message') or body}")
    solution = body.get("solution") or {}
    return int(solution.get("status") or 0), str(solution.get("response") or "")
