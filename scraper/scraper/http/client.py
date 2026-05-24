"""``AntiBotClient`` — the single HTTP choke point used by every pipeline stage.

Combines: User-Agent + header rotation, per-domain adaptive throttle and
concurrency limit, proxy pool, rotating session pool, exponential backoff
retry (tenacity), and a FlareSolverr fallback that activates after a
configurable number of consecutive blocks per domain.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Literal
from urllib.parse import urlparse

import httpx
from pydantic import BaseModel
from tenacity import AsyncRetrying, RetryError, stop_after_attempt, wait_exponential_jitter

from scraper.config import HttpSettings, load_settings
from scraper.exceptions import BlockedError, FetchError, NotFoundError
from scraper.http.fingerprint import HeaderFingerprintFactory, UserAgentPool
from scraper.http.flaresolverr import FlareSolverrClient
from scraper.http.proxy_pool import Proxy, ProxyPool
from scraper.http.session_pool import Session, SessionPool
from scraper.http.throttle import AdaptiveThrottler, DomainConcurrencyLimiter
from scraper.logging_setup import get_logger

logger = get_logger(__name__)


class FetchResponse(BaseModel):
    """Outcome of one fetch — passed up to the pipeline."""

    status: int
    text: str
    content: bytes
    final_url: str
    via_flaresolverr: bool


@dataclass
class _Attempt:
    """One-shot per-request state shared by helpers."""

    url: str
    domain: str
    expect: Literal["html", "pdf"]
    proxy: Proxy | None = None
    session: Session | None = None


class AntiBotClient:
    """High-level GET facade. Construct once per worker process."""

    def __init__(self) -> None:
        cfg: HttpSettings = load_settings().http
        self._cfg = cfg
        self._ua_pool = UserAgentPool()
        self._headers = HeaderFingerprintFactory()
        self._throttle = AdaptiveThrottler(base_ms=cfg.base_delay_ms, jitter_ms=cfg.jitter_ms)
        self._limiter = DomainConcurrencyLimiter(cfg.per_domain_concurrency)
        self._proxies = ProxyPool(load_settings().proxies)
        self._sessions = SessionPool(max_requests=cfg.session_max_requests, timeout_s=cfg.timeout_s)
        self._flare = FlareSolverrClient(cfg.flaresolverr_url, timeout_s=cfg.timeout_s * 2)
        self._block_streak: dict[str, int] = {}

    async def get(self, url: str, *, expect: Literal["html", "pdf"] = "html") -> FetchResponse:
        """Fetch ``url`` with anti-bot protection. Raises :class:`FetchError` on terminal failure."""
        try:
            async for attempt in AsyncRetrying(
                stop=stop_after_attempt(self._cfg.max_retries),
                wait=wait_exponential_jitter(initial=self._cfg.backoff_base_s, max=self._cfg.backoff_max_s),
                reraise=True,
            ):
                with attempt:
                    return await self._attempt(url, expect)
        except RetryError as exc:
            raise FetchError(f"retries exhausted for {url}") from exc
        raise FetchError(f"no response for {url}")  # unreachable

    async def aclose(self) -> None:
        """Release every owned session — call on worker shutdown."""
        await self._sessions.aclose()

    @property
    def proxy_pool(self) -> ProxyPool:
        """Exposed so metrics callbacks can read ``healthy_count``."""
        return self._proxies

    @property
    def throttler(self) -> AdaptiveThrottler:
        """Exposed so metrics callbacks can read per-domain delays."""
        return self._throttle

    async def _attempt(self, url: str, expect: Literal["html", "pdf"]) -> FetchResponse:
        """One retry attempt. Selects transport, makes the call, classifies the response."""
        import asyncio
        domain = urlparse(url).hostname or ""
        attempt = _Attempt(url=url, domain=domain, expect=expect)
        await self._throttle.wait(domain)
        
        # PDF downloads are more likely to trigger blocks — add extra delay
        if expect == "pdf":
            await asyncio.sleep(0.5)
        
        async with self._limiter.slot(domain):
            return await self._run_once(attempt)

    async def _run_once(self, attempt: _Attempt) -> FetchResponse:
        if self._should_use_flare(attempt.domain):
            return await self._via_flare(attempt)
        return await self._via_httpx(attempt)

    def _should_use_flare(self, domain: str) -> bool:
        """Escalate after ``flaresolverr_after_blocks`` consecutive blocks per domain."""
        return self._block_streak.get(domain, 0) >= self._cfg.flaresolverr_after_blocks

    async def _via_httpx(self, attempt: _Attempt) -> FetchResponse:
        """Plain (or proxied) httpx fetch, with anti-bot accounting on the result."""
        attempt.proxy = self._proxies.acquire()
        proxy_url = attempt.proxy.url if attempt.proxy else None
        attempt.session = await self._sessions.acquire(proxy_url)
        ua = self._ua_pool.pick()
        headers = self._headers.build(ua)
        try:
            response = await attempt.session.client.get(attempt.url, headers=headers)
        except httpx.HTTPError as exc:
            await self._on_transport_error(attempt)
            raise FetchError(f"transport error: {exc}") from exc
        return self._classify(attempt, response)

    async def _on_transport_error(self, attempt: _Attempt) -> None:
        """Mark the proxy unhealthy and retire the session on transport-level failure."""
        self._proxies.report(attempt.proxy, ok=False)
        if attempt.session is not None:
            await self._sessions.retire(attempt.session)

    def _classify(self, attempt: _Attempt, response: httpx.Response) -> FetchResponse:
        """Inspect status, update throttle/blocks, raise on retryable / terminal failures."""
        status = response.status_code
        self._throttle.record(attempt.domain, status, block_statuses=tuple(self._cfg.block_statuses))
        self._proxies.report(attempt.proxy, ok=status < 400)
        if status == 404:
            self._block_streak[attempt.domain] = 0
            raise NotFoundError(f"404 for {attempt.url}")
        if status in self._cfg.block_statuses:
            self._block_streak[attempt.domain] = self._block_streak.get(attempt.domain, 0) + 1
            raise BlockedError(f"blocked status={status} for {attempt.url}")
        if status >= 500:
            raise FetchError(f"server error {status} for {attempt.url}")
        if status >= 400:
            raise FetchError(f"client error {status} for {attempt.url}")
        self._block_streak[attempt.domain] = 0
        return _to_fetch_response(response, via_flaresolverr=False)

    async def _via_flare(self, attempt: _Attempt) -> FetchResponse:
        """Last-resort fetch through FlareSolverr. Resets the per-domain block streak."""
        if attempt.expect == "pdf":
            # FlareSolverr returns rendered HTML; it cannot serve binary PDFs.
            raise FetchError("FlareSolverr cannot fetch PDF resources")
        status, html = await self._flare.get(attempt.url)
        if status >= 400:
            raise FetchError(f"FlareSolverr status={status} for {attempt.url}")
        self._block_streak[attempt.domain] = 0
        return FetchResponse(
            status=status, text=html, content=html.encode("utf-8"),
            final_url=attempt.url, via_flaresolverr=True,
        )


def _to_fetch_response(response: httpx.Response, *, via_flaresolverr: bool) -> FetchResponse:
    """Convert an httpx response into the framework's :class:`FetchResponse` value object."""
    return FetchResponse(
        status=response.status_code,
        text=response.text,
        content=response.content,
        final_url=str(response.url),
        via_flaresolverr=via_flaresolverr,
    )
