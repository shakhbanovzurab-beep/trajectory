import asyncio
import logging

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

_semaphore = asyncio.Semaphore(5)


class HHClient:
    def __init__(self) -> None:
        self.base_url = settings.hh_base_url
        self.headers = {
            "Authorization": f"Bearer {settings.hh_token}",
            "User-Agent": "Trajectory-EdTech/1.0 (x-trajectory.ru)",
        }

    async def _request(self, client: httpx.AsyncClient, url: str, params: dict | None = None) -> dict | None:
        async with _semaphore:
            for attempt in range(3):
                try:
                    resp = await client.get(url, params=params, headers=self.headers, timeout=30.0)
                    if resp.status_code == 200:
                        return resp.json()
                    if resp.status_code == 429 or resp.status_code >= 500:
                        wait = 2**attempt
                        logger.warning("hh.ru %s for %s, retrying in %ds", resp.status_code, url, wait)
                        await asyncio.sleep(wait)
                        continue
                    if resp.status_code == 403:
                        logger.error("hh.ru 403 Forbidden for %s — check token", url)
                        return None
                    logger.error("hh.ru %s for %s", resp.status_code, url)
                    return None
                except httpx.RequestError as e:
                    logger.error("Request error for %s: %s", url, e)
                    await asyncio.sleep(2**attempt)
            return None

    async def search_vacancies(
        self,
        client: httpx.AsyncClient,
        text: str,
        page: int = 0,
        per_page: int = 100,
        area: int | str | None = None,
        employment: str | None = None,
        label: str | None = None,
        experience: str | None = None,
    ) -> dict | None:
        params: dict = {
            "text": text,
            "per_page": per_page,
            "page": page,
            "search_field": "name",
        }
        if area is not None:
            params["area"] = area
        if employment:
            params["employment"] = employment
        if label:
            params["label"] = label
        if experience:
            params["experience"] = experience
        return await self._request(client, f"{self.base_url}/vacancies", params)

    async def get_vacancy_detail(self, client: httpx.AsyncClient, vacancy_id: str) -> dict | None:
        return await self._request(client, f"{self.base_url}/vacancies/{vacancy_id}")

    async def check_vacancy_archived(
        self, client: httpx.AsyncClient, vacancy_id: str
    ) -> bool | None:
        """Return True if archived/deleted, False if active, None on transient error.

        Used by the stale-recheck job to mark vacancies silently removed from HH.
        404 → archived. 200 → reads ``archived`` flag. 403/5xx/network → None.
        """
        url = f"{self.base_url}/vacancies/{vacancy_id}"
        async with _semaphore:
            try:
                resp = await client.get(url, headers=self.headers, timeout=30.0)
            except httpx.RequestError:
                return None
        if resp.status_code == 404:
            return True
        if resp.status_code == 200:
            try:
                return bool(resp.json().get("archived", False))
            except ValueError:
                return None
        return None


hh_client = HHClient()
