"""DaData wrapper for INN auto-fill.

Two endpoints:
- /suggest/party — returns up to 10 suggestions for a partial INN/name (live autocomplete).
- /findById/party — returns the canonical record for a specific INN.

Cached in Redis for 24 h (org data rarely changes; cache invalidates by key TTL).
Returns None silently when DaData is not configured — frontend treats this as
"manual entry only", which is the documented fallback in the plan.
"""

from __future__ import annotations

import json
import logging

import httpx

from app.config import settings
from app.services.cache_service import cache_get, cache_set

logger = logging.getLogger(__name__)

_CACHE_TTL = 86400  # 24h
_TIMEOUT = 6.0


def _is_configured() -> bool:
    return bool(settings.dadata_api_key)


def _headers() -> dict[str, str]:
    return {
        "Authorization": f"Token {settings.dadata_api_key}",
        "Content-Type": "application/json",
        "Accept": "application/json",
    }


async def _post(path: str, body: dict) -> dict | None:
    if not _is_configured():
        return None
    url = f"{settings.dadata_base_url}/{path}"
    try:
        async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
            resp = await client.post(url, headers=_headers(), json=body)
            resp.raise_for_status()
            return resp.json()
    except httpx.HTTPError as e:
        logger.warning("DaData %s failed: %s", path, e)
        return None


def _suggestion(item: dict) -> dict:
    data = item.get("data") or {}
    return {
        "inn": data.get("inn") or "",
        "legal_name": item.get("value") or data.get("name", {}).get("full_with_opf", ""),
        "ogrn": data.get("ogrn"),
        "legal_address": (data.get("address") or {}).get("value"),
    }


async def suggest_party(query: str, count: int = 10) -> list[dict]:
    """Live autocomplete by INN, name, or company short name."""
    query = (query or "").strip()
    if len(query) < 2:
        return []
    cache_key = f"dadata:suggest:{query[:60]}:{count}"
    cached = await cache_get(cache_key)
    if cached is not None:
        return json.loads(cached) if isinstance(cached, str) else cached

    body = {"query": query, "count": min(max(count, 1), 20)}
    payload = await _post("suggest/party", body)
    if not payload:
        return []
    items = payload.get("suggestions") or []
    result = [_suggestion(it) for it in items if (it.get("data") or {}).get("inn")]
    await cache_set(cache_key, result, _CACHE_TTL)
    return result


async def lookup_by_inn(inn: str) -> dict | None:
    """Return the canonical record for an INN, or None if not found / not configured."""
    inn = (inn or "").strip()
    if not _valid_inn_shape(inn):
        return None
    cache_key = f"dadata:findById:{inn}"
    cached = await cache_get(cache_key)
    if cached is not None:
        return json.loads(cached) if isinstance(cached, str) else cached

    body = {"query": inn, "count": 1}
    payload = await _post("findById/party", body)
    if not payload:
        return None
    items = payload.get("suggestions") or []
    if not items:
        return None
    result = _suggestion(items[0])
    await cache_set(cache_key, result, _CACHE_TTL)
    return result


def _valid_inn_shape(inn: str) -> bool:
    return inn.isdigit() and len(inn) in (10, 12)
