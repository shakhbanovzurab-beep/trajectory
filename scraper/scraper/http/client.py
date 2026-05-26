"""``AntiBotClient`` — the single HTTP choke point used by every pipeline stage.

Combines: User-Agent + header rotation, per-domain adaptive throttle and
concurrency limit, proxy pool, rotating session pool, exponential backoff
retry (tenacity), and a FlareSolverr fallback that activates after a
configurable number of consecutive blocks per domain.
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from email.utils import parsedate_to_datetime
from datetime import datetime, timezone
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
    referer: str | None = None
    warmup_url: str | None = None
    proxy: Proxy | None = None
    session: Session | None = None


class AntiBotClient:
    """High-level GET facade. Construct once per worker process."""

    def __init__(self) -> None:
        cfg: HttpSettings = load_settings().http
        self._cfg = cfg
        self._ua_pool = UserAgentPool()
        self._headers = HeaderFingerprintFactory()
        self._throttle = AdaptiveThrottler(
            base_ms=cfg.base_delay_ms, jitter_ms=cfg.jitter_ms, max_ms=cfg.max_delay_ms,
        )
        self._limiter = DomainConcurrencyLimiter(cfg.per_domain_concurrency)
        self._proxies = ProxyPool(load_settings().proxies)
        self._sessions = SessionPool(max_requests=cfg.session_max_requests, timeout_s=cfg.timeout_s)
        self._flare = FlareSolverrClient(cfg.flaresolverr_url, timeout_s=cfg.timeout_s * 2)
        self._block_streak: dict[str, int] = {}
        self._last_block_ts: dict[str, float] = {}

    async def get(
        self,
        url: str,
        *,
        expect: Literal["html", "pdf"] = "html",
        referer: str | None = None,
        warmup_url: str | None = None,
    ) -> FetchResponse:
        """Fetch ``url`` with anti-bot protection. Raises :class:`FetchError` on terminal failure.

        When ``warmup_url`` is supplied, every attempt first solves that URL
        via FlareSolverr (in a real browser) and replays ``url`` on a fresh
        httpx client carrying the cookies + UA from the solve. This is the
        only path that gets past cyberleninka's PDF rate-limit.
        """
        try:
            async for attempt in AsyncRetrying(
                stop=stop_after_attempt(self._cfg.max_retries),
                wait=wait_exponential_jitter(initial=self._cfg.backoff_base_s, max=self._cfg.backoff_max_s),
                reraise=True,
            ):
                with attempt:
                    return await self._attempt(url, expect, referer, warmup_url)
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

    async def _attempt(
        self,
        url: str,
        expect: Literal["html", "pdf"],
        referer: str | None,
        warmup_url: str | None,
    ) -> FetchResponse:
        """One retry attempt. Selects transport, makes the call, classifies the response."""
        domain = urlparse(url).hostname or ""
        attempt = _Attempt(
            url=url, domain=domain, expect=expect, referer=referer, warmup_url=warmup_url,
        )
        await self._throttle.wait(domain)
        async with self._limiter.slot(domain):
            return await self._run_once(attempt)

    async def _run_once(self, attempt: _Attempt) -> FetchResponse:
        # PDF with warmup: FlareSolverr solves the article page, we replay
        # /pdf on a fresh httpx client carrying its cookies + UA.
        if attempt.warmup_url:
            return await self._via_warmed_session(attempt)
        # FlareSolverr cannot serve PDFs — only escalate for HTML. PDF without
        # warmup stays on httpx and relies on session rotation + cooldown.
        if attempt.expect == "html" and self._should_use_flare(attempt.domain):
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
        headers = self._headers.build(ua, referer=attempt.referer)
        try:
            response = await attempt.session.client.get(attempt.url, headers=headers)
        except httpx.HTTPError as exc:
            await self._on_transport_error(attempt)
            raise FetchError(f"transport error: {exc}") from exc
        return await self._classify(attempt, response)

    async def _on_transport_error(self, attempt: _Attempt) -> None:
        """Mark the proxy unhealthy and retire the session on transport-level failure."""
        self._proxies.report(attempt.proxy, ok=False)
        if attempt.session is not None:
            await self._sessions.retire(attempt.session)

    async def _classify(self, attempt: _Attempt, response: httpx.Response) -> FetchResponse:
        """Inspect status, update throttle/blocks, raise on retryable / terminal failures."""
        status = response.status_code
        self._throttle.record(attempt.domain, status, block_statuses=tuple(self._cfg.block_statuses))
        self._proxies.report(attempt.proxy, ok=status < 400)
        if status == 404:
            self._block_streak[attempt.domain] = 0
            raise NotFoundError(f"404 for {attempt.url}")
        if status in self._cfg.block_statuses:
            await self._on_block(attempt, response)
            raise BlockedError(f"blocked status={status} for {attempt.url}")
        if status >= 500:
            raise FetchError(f"server error {status} for {attempt.url}")
        if status >= 400:
            raise FetchError(f"client error {status} for {attempt.url}")
        # "Soft" block: 200 OK but the body is wrong shape for what we asked
        # for. cyberleninka returns an HTML challenge page on its ``/pdf``
        # endpoint when rate-limiting — same machinery as a hard 403 should
        # kick in (retire session, cool down, retry).
        if attempt.expect == "pdf" and not response.content.startswith(b"%PDF"):
            await self._on_block(attempt, response)
            raise BlockedError(f"soft-block: PDF endpoint returned non-PDF body for {attempt.url}")
        self._block_streak[attempt.domain] = 0
        return _to_fetch_response(response, via_flaresolverr=False)

    async def _on_block(self, attempt: _Attempt, response: httpx.Response) -> None:
        """Burn the current identity and enforce a domain-wide cooldown.

        The cookie jar + Sec-CH-UA + UA combo on the current session is now
        flagged; reusing it on the very next request would just earn another
        block. Retire the session so the next attempt builds a fresh one. We
        only grow the per-domain streak when this block is a *new* incident:
        if another worker recorded a block in the last few seconds, this is a
        straggler from the same wave and must not compound the wait. (Cannot
        rely on ``throttle.in_cooldown`` for this because ``wait()`` itself
        pushes ``_next_allowed`` forward on every call, so the cooldown window
        check is always True under load.)
        """
        now = time.monotonic()
        last_block = self._last_block_ts.get(attempt.domain, 0.0)
        wave_window_s = max(2.0, self._cfg.cooldown_floor_s_after_block / 4.0)
        if last_block and (now - last_block) < wave_window_s:
            if attempt.session is not None:
                await self._sessions.retire(attempt.session)
            logger.warning(
                "fetch.blocked.straggler",
                url=attempt.url, status=response.status_code,
                streak=self._block_streak.get(attempt.domain, 0),
                wave_age_s=round(now - last_block, 2),
            )
            return
        self._last_block_ts[attempt.domain] = now
        streak = min(self._block_streak.get(attempt.domain, 0) + 1, 5)
        self._block_streak[attempt.domain] = streak
        if attempt.session is not None:
            await self._sessions.retire(attempt.session)
        retry_after = _parse_retry_after(response.headers.get("Retry-After"))
        floor = self._cfg.cooldown_floor_s_after_block * streak
        cooldown = max(retry_after, float(floor))
        if cooldown > 0:
            await self._throttle.apply_cooldown(attempt.domain, cooldown)
        logger.warning(
            "fetch.blocked",
            url=attempt.url, status=response.status_code, streak=streak,
            cooldown_s=round(cooldown, 1), retry_after=retry_after,
        )

    async def _via_warmed_session(self, attempt: _Attempt) -> FetchResponse:
        """Solve ``warmup_url`` in FlareSolverr, replay ``url`` with its cookies+UA.

        cyberleninka's ``/pdf`` endpoint serves an HTML challenge page unless
        the client has cookies set by a recent visit to the matching article
        HTML page. A real browser visiting the article naturally collects
        those — FlareSolverr renders the article in a real browser, hands
        back its cookies + UA, and we attach them to a one-shot httpx client
        for the actual PDF download.
        """
        warmup = attempt.warmup_url or attempt.url
        solve = await self._flare.solve(warmup)
        if solve.status >= 400:
            raise FetchError(f"warmup solve {solve.status} for {warmup}")
        cookies = {
            c["name"]: c["value"]
            for c in solve.cookies
            if isinstance(c, dict) and "name" in c and "value" in c
        }
        ua = solve.user_agent or self._ua_pool.pick()
        headers = self._headers.build(ua, referer=warmup)
        try:
            async with httpx.AsyncClient(
                timeout=self._cfg.timeout_s, follow_redirects=True, cookies=cookies,
            ) as client:
                response = await client.get(attempt.url, headers=headers)
        except httpx.HTTPError as exc:
            raise FetchError(f"warmed transport error: {exc}") from exc
        return await self._classify_warmed(attempt, response)

    async def _classify_warmed(
        self, attempt: _Attempt, response: httpx.Response,
    ) -> FetchResponse:
        """Lightweight classifier for the warmed-session path.

        Skips proxy/session bookkeeping (this codepath does not use the pool)
        but still treats soft-blocked PDFs as blocks so the retry loop can try
        another warmup round.
        """
        status = response.status_code
        if status == 404:
            self._block_streak[attempt.domain] = 0
            raise NotFoundError(f"404 for {attempt.url}")
        if status >= 400:
            await self._on_block(attempt, response)
            raise BlockedError(f"warmed pdf status={status} for {attempt.url}")
        if attempt.expect == "pdf" and not response.content.startswith(b"%PDF"):
            await self._on_block(attempt, response)
            raise BlockedError(f"warmed pdf still got HTML body for {attempt.url}")
        self._block_streak[attempt.domain] = 0
        return FetchResponse(
            status=status,
            text="" if attempt.expect == "pdf" else response.text,
            content=response.content,
            final_url=str(response.url),
            via_flaresolverr=True,
        )

    async def _via_flare(self, attempt: _Attempt) -> FetchResponse:
        """Last-resort fetch through FlareSolverr. Resets the per-domain block streak."""
        status, html = await self._flare.get(attempt.url)
        if status >= 400:
            raise FetchError(f"FlareSolverr status={status} for {attempt.url}")
        self._block_streak[attempt.domain] = 0
        return FetchResponse(
            status=status, text=html, content=html.encode("utf-8"),
            final_url=attempt.url, via_flaresolverr=True,
        )


def _parse_retry_after(raw: str | None) -> float:
    """Parse a ``Retry-After`` header value into seconds. Returns 0 when absent/garbled."""
    if not raw:
        return 0.0
    raw = raw.strip()
    if raw.isdigit():
        return float(raw)
    try:
        when = parsedate_to_datetime(raw)
    except (TypeError, ValueError):
        return 0.0
    if when.tzinfo is None:
        when = when.replace(tzinfo=timezone.utc)
    return max(0.0, (when - datetime.now(timezone.utc)).total_seconds())


def _to_fetch_response(response: httpx.Response, *, via_flaresolverr: bool) -> FetchResponse:
    """Convert an httpx response into the framework's :class:`FetchResponse` value object."""
    return FetchResponse(
        status=response.status_code,
        text=response.text,
        content=response.content,
        final_url=str(response.url),
        via_flaresolverr=via_flaresolverr,
    )
