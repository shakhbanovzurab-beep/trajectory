"""HTTP client for datasciencejobs.com via FlareSolverr (Cloudflare bypass)."""

import asyncio
import logging

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

_semaphore = asyncio.Semaphore(2)

DSJ_BASE = "https://datasciencejobs.com"

# Category slug → direction hint (used as fallback for classify_direction)
DSJ_CATEGORIES: list[tuple[str, str]] = [
    ("ai", "LLM Engineer"),
    ("machine-learning", "ML Engineer"),
    ("data-science", "Data Scientist"),
    ("deep-learning", "Deep Learning Engineer"),
    ("data-engineering", "Data Engineer"),
    ("computer-vision", "CV Engineer"),
]


class DSJClient:
    """Fetches datasciencejobs.com pages via FlareSolverr to bypass Cloudflare."""

    async def fetch_page(
        self, client: httpx.AsyncClient, url: str,
    ) -> str | None:
        flare_url = settings.flaresolverr_url
        if not flare_url:
            logger.warning("FLARESOLVERR_URL not set — cannot fetch DSJ pages")
            return None

        payload = {
            "cmd": "request.get",
            "url": url,
            "maxTimeout": 60000,
        }

        async with _semaphore:
            for attempt in range(3):
                try:
                    resp = await client.post(
                        f"{flare_url}/v1",
                        json=payload,
                        timeout=90.0,
                    )
                    if resp.status_code != 200:
                        logger.warning(
                            "FlareSolverr HTTP %s for %s, attempt %d",
                            resp.status_code, url, attempt + 1,
                        )
                        await asyncio.sleep(5 * (attempt + 1))
                        continue

                    data = resp.json()
                    solution = data.get("solution", {})
                    html = solution.get("response", "")

                    if solution.get("status") == 200 and html:
                        return html

                    logger.warning(
                        "FlareSolverr status=%s for %s",
                        data.get("status"), url,
                    )
                    await asyncio.sleep(5 * (attempt + 1))

                except httpx.RequestError as exc:
                    logger.error(
                        "FlareSolverr request error for %s: %s", url, exc,
                    )
                    await asyncio.sleep(3 * (attempt + 1))
        return None

    async def list_category(
        self, client: httpx.AsyncClient, category: str, page: int = 1,
    ) -> str | None:
        url = f"{DSJ_BASE}/categories/{category}/"
        if page > 1:
            url = f"{DSJ_BASE}/categories/{category}/page/{page}/"
        return await self.fetch_page(client, url)

    async def get_job_detail(
        self, client: httpx.AsyncClient, job_path: str,
    ) -> str | None:
        url = job_path if job_path.startswith("http") else f"{DSJ_BASE}{job_path}"
        return await self.fetch_page(client, url)


dsj_client = DSJClient()
