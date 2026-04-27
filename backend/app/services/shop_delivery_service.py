"""Unified delivery service: CDEK, Pochta Russia, marketplace PVZ."""

from __future__ import annotations

import logging
import time
from typing import Any

import httpx

from app.config import settings

logger = logging.getLogger(__name__)

# ── CDEK ─────────────────────────────────────────────────────

_CDEK_PROD = "https://api.cdek.ru/v2"
_CDEK_TEST = "https://api.edu.cdek.ru/v2"
_CDEK_TEST_ID = "wqGwiQx0gg8mLtiEKsUinjVSICCjtTEP"
_CDEK_TEST_SECRET = "RmAmgvSgSl1yirlz9QupbzOJVqhCxcP5"

_cdek_token: dict[str, Any] = {"token": "", "expires": 0}

# Tariff 136 = store→store economy, 137 = store→door economy
_CDEK_TARIFF_PVZ = 136
_CDEK_TARIFF_DOOR = 137


def _cdek_base() -> str:
    return _CDEK_TEST if settings.cdek_test_mode else _CDEK_PROD


def _cdek_creds() -> tuple[str, str]:
    if settings.cdek_test_mode:
        return _CDEK_TEST_ID, _CDEK_TEST_SECRET
    return settings.cdek_client_id, settings.cdek_client_secret


async def _cdek_auth() -> str | None:
    """Get or refresh CDEK OAuth2 token."""
    if _cdek_token["token"] and time.time() < _cdek_token["expires"] - 60:
        return _cdek_token["token"]
    cid, secret = _cdek_creds()
    try:
        async with httpx.AsyncClient(timeout=10) as c:
            r = await c.post(
                f"{_cdek_base()}/oauth/token",
                data={
                    "grant_type": "client_credentials",
                    "client_id": cid,
                    "client_secret": secret,
                },
            )
            r.raise_for_status()
            data = r.json()
        _cdek_token["token"] = data["access_token"]
        _cdek_token["expires"] = time.time() + data.get("expires_in", 3600)
        return _cdek_token["token"]
    except Exception:
        logger.warning("CDEK auth failed", exc_info=True)
        return None


async def cdek_pickup_points(city_code: int) -> list[dict]:
    """Get CDEK pickup points for a city."""
    token = await _cdek_auth()
    if not token:
        return []
    try:
        async with httpx.AsyncClient(timeout=15) as c:
            r = await c.get(
                f"{_cdek_base()}/deliverypoints",
                params={"city_code": city_code, "type": "PVZ"},
                headers={"Authorization": f"Bearer {token}"},
            )
            r.raise_for_status()
        return [_normalize_cdek_point(p) for p in r.json()]
    except Exception:
        logger.warning("CDEK PVZ fetch failed", exc_info=True)
        return []


def _normalize_cdek_point(p: dict) -> dict:
    loc = p.get("location", {})
    return {
        "id": f"cdek_{p['code']}",
        "provider": "cdek",
        "code": p["code"],
        "name": p.get("name", "СДЭК"),
        "address": loc.get("address_full") or loc.get("address", ""),
        "lat": loc.get("latitude", 0),
        "lng": loc.get("longitude", 0),
        "work_time": p.get("work_time", ""),
        "phone": (p.get("phones") or [{}])[0].get("number", ""),
    }


async def cdek_calculate(
    from_code: int, to_code: int, weight: int,
) -> dict | None:
    """Calculate CDEK delivery cost and time."""
    token = await _cdek_auth()
    if not token:
        return None
    body = {
        "tariff_code": _CDEK_TARIFF_PVZ,
        "from_location": {"code": from_code},
        "to_location": {"code": to_code},
        "packages": [{"weight": weight}],
    }
    async with httpx.AsyncClient(timeout=10) as c:
        r = await c.post(
            f"{_cdek_base()}/calculator/tariff",
            json=body,
            headers={
                "Authorization": f"Bearer {token}",
                "Content-Type": "application/json",
            },
        )
    if r.status_code != 200:
        logger.warning("CDEK calc error: %s", r.text)
        return None
    data = r.json()
    return {
        "provider": "cdek",
        "cost": int(float(data.get("total_sum", 0)) * 100),
        "days_min": data.get("period_min", 3),
        "days_max": data.get("period_max", 7),
        "currency": "RUB",
    }


async def cdek_create_order(
    order_number: str,
    tariff_code: int,
    delivery_point: str,
    sender_city: int,
    recipient: dict,
    packages: list[dict],
) -> dict | None:
    """Register shipment in CDEK."""
    token = await _cdek_auth()
    if not token:
        return None
    body = {
        "number": order_number,
        "tariff_code": tariff_code,
        "delivery_point": delivery_point,
        "from_location": {"code": sender_city},
        "recipient": {
            "name": recipient["name"],
            "phones": [{"number": recipient["phone"]}],
        },
        "packages": packages,
    }
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.post(
            f"{_cdek_base()}/orders",
            json=body,
            headers={
                "Authorization": f"Bearer {token}",
                "Content-Type": "application/json",
            },
        )
    if r.status_code not in (200, 202):
        logger.error("CDEK order error: %s", r.text)
        return None
    return r.json()


# ── Pochta Russia ────────────────────────────────────────────

_POCHTA_TARIFF = "https://tariff.pochta.ru/v2/calculate/tariff"
_POCHTA_OFFICES = "https://otpravka.pochta.ru/1.0/user-shipping-points"

# Object 47030 = Parcel 1st class (fast), 27020 = Parcel standard
_POCHTA_OBJECT = 47030


async def pochta_calculate(
    from_zip: str, to_zip: str, weight: int,
) -> dict | None:
    """Calculate Pochta Russia delivery cost via public API."""
    params = {
        "object": _POCHTA_OBJECT,
        "from": from_zip,
        "to": to_zip,
        "weight": weight,
        "pack": 10,  # standard box
        "closed": 1,
        "service": "112",  # fragile
    }
    async with httpx.AsyncClient(timeout=10) as c:
        r = await c.get(
            _POCHTA_TARIFF, params=params,
            headers={"Accept": "application/json"},
        )
    if r.status_code != 200:
        logger.warning("Pochta calc error: %s", r.text)
        return None
    data = r.json()
    pay = data.get("pay", 0)
    nds = data.get("nds", 0)
    total_kop = pay + nds  # already in kopecks
    return {
        "provider": "russian_post",
        "cost": total_kop,
        "days_min": data.get("delivery", {}).get("min", 5),
        "days_max": data.get("delivery", {}).get("max", 14),
        "currency": "RUB",
    }


async def pochta_offices_by_coords(
    lat: float, lng: float, limit: int = 30,
) -> list[dict]:
    """Get nearby post offices via Pochta API."""
    url = "https://otpravka.pochta.ru/postoffice/1.0/nearby"
    params = {
        "latitude": lat, "longitude": lng,
        "top": limit, "filter": "ALL",
    }
    headers = {"Accept": "application/json;charset=UTF-8"}
    try:
        async with httpx.AsyncClient(timeout=10) as c:
            r = await c.get(url, params=params, headers=headers)
        if r.status_code != 200:
            return await _pochta_fallback(lat, lng, limit)
        items = r.json() if isinstance(r.json(), list) else []
        return [_normalize_pochta_point(p) for p in items[:limit]]
    except Exception:
        return await _pochta_fallback(lat, lng, limit)


async def _pochta_fallback(
    lat: float, lng: float, limit: int,
) -> list[dict]:
    """Fallback: use DaData suggest for postal offices."""
    url = "https://suggestions.dadata.ru/suggestions/api/4_1/rs/suggest/postal_unit"
    body = {"lat": lat, "lon": lng, "count": limit}
    try:
        async with httpx.AsyncClient(timeout=8) as c:
            r = await c.post(
                url, json=body,
                headers={"Content-Type": "application/json"},
            )
        if r.status_code != 200:
            return []
        items = r.json().get("suggestions", [])
        return [_normalize_dadata_pochta(s) for s in items[:limit]]
    except Exception:
        return []


def _normalize_pochta_point(p: dict) -> dict:
    return {
        "id": f"pochta_{p.get('postalCode', p.get('postal-code', ''))}",
        "provider": "russian_post",
        "code": str(p.get("postalCode", p.get("postal-code", ""))),
        "name": f"Почта России {p.get('postalCode', p.get('postal-code', ''))}",
        "address": p.get("address", {}).get("addressDescription", "")
        if isinstance(p.get("address"), dict)
        else str(p.get("address", "")),
        "lat": float(p.get("latitude", 0)),
        "lng": float(p.get("longitude", 0)),
        "work_time": _pochta_work_time(p.get("workTime", p.get("schedule", []))),
        "phone": p.get("phone", ""),
    }


def _normalize_dadata_pochta(s: dict) -> dict:
    data = s.get("data", {})
    return {
        "id": f"pochta_{data.get('postal_code', '')}",
        "provider": "russian_post",
        "code": data.get("postal_code", ""),
        "name": f"Почта России {data.get('postal_code', '')}",
        "address": data.get("address_str", s.get("value", "")),
        "lat": float(data.get("geo_lat", 0)),
        "lng": float(data.get("geo_lon", 0)),
        "work_time": "",
        "phone": "",
    }


def _pochta_work_time(schedule: list | str) -> str:
    if isinstance(schedule, str):
        return schedule
    if not schedule:
        return ""
    parts = []
    for s in schedule[:2]:
        if isinstance(s, dict):
            day = s.get("weekday", "")
            begin = s.get("begin", "")
            end = s.get("end", "")
            if begin and end:
                parts.append(f"{day}: {begin}-{end}")
    return ", ".join(parts) if parts else ""


# ── City lookup ──────────────────────────────────────────────

async def cdek_city_code(city_name: str) -> int | None:
    """Resolve city name to CDEK city code."""
    token = await _cdek_auth()
    if not token:
        return None
    try:
        async with httpx.AsyncClient(timeout=10) as c:
            r = await c.get(
                f"{_cdek_base()}/location/cities",
                params={"city": city_name, "country_codes": "RU", "size": 1},
                headers={"Authorization": f"Bearer {token}"},
            )
        if r.status_code != 200 or not r.json():
            return None
        return r.json()[0].get("code")
    except Exception:
        logger.warning("CDEK city lookup failed", exc_info=True)
        return None


# ── Unified interface ────────────────────────────────────────

async def get_pickup_points(
    lat: float, lng: float,
    city_name: str | None = None,
    providers: list[str] | None = None,
) -> list[dict]:
    """Get pickup points from all providers near coordinates."""
    import asyncio
    allowed = set(providers or ["cdek", "russian_post"])
    tasks: list = []
    labels: list[str] = []
    if "cdek" in allowed and city_name:
        code = await cdek_city_code(city_name)
        if code:
            tasks.append(cdek_pickup_points(code))
            labels.append("cdek")
    if "russian_post" in allowed:
        tasks.append(pochta_offices_by_coords(lat, lng))
        labels.append("russian_post")
    results = await asyncio.gather(*tasks, return_exceptions=True)
    points: list[dict] = []
    for label, res in zip(labels, results):
        if isinstance(res, Exception):
            logger.warning("PVZ fetch failed for %s: %s", label, res)
            continue
        points.extend(res)
    return points


async def calculate_shipping(
    city_name: str, zip_code: str | None, weight: int,
) -> list[dict]:
    """Calculate shipping cost for all available carriers."""
    import asyncio
    results: list[dict] = []
    tasks = []
    sender = settings.shop_sender_city_code
    cdek_code = await cdek_city_code(city_name)
    if cdek_code:
        tasks.append(("cdek", cdek_calculate(sender, cdek_code, weight)))
    if zip_code:
        tasks.append(("pochta", pochta_calculate("101000", zip_code, weight)))
    task_results = await asyncio.gather(
        *[t[1] for t in tasks], return_exceptions=True,
    )
    for i, (label, _) in enumerate(tasks):
        res = task_results[i]
        if isinstance(res, Exception) or res is None:
            logger.warning("Calc failed for %s: %s", label, res)
            continue
        results.append(res)
    return results
