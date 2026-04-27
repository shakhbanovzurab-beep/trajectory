"""Shop delivery endpoints: PVZ search, tariff calculation, geolocation."""

from __future__ import annotations

from fastapi import APIRouter, Query, Request

from app.services.shop_delivery_service import (
    calculate_shipping,
    get_pickup_points,
)
from app.config import settings

router = APIRouter(prefix="/shop/delivery", tags=["shop-delivery"])


@router.get("/pickup-points")
async def list_pickup_points(
    lat: float = Query(..., description="Latitude"),
    lng: float = Query(..., description="Longitude"),
    city: str | None = Query(None, description="City name for CDEK lookup"),
    providers: str | None = Query(None, description="Comma-separated providers"),
) -> list[dict]:
    provider_list = providers.split(",") if providers else None
    return await get_pickup_points(lat, lng, city, provider_list)


@router.get("/calculate")
async def calc_shipping(
    city: str = Query(..., description="Destination city"),
    zip_code: str | None = Query(None, description="Postal code"),
    weight: int = Query(
        default=0, description="Weight in grams, 0 for default",
    ),
) -> list[dict]:
    w = weight if weight > 0 else settings.shop_default_weight
    return await calculate_shipping(city, zip_code, w)


@router.get("/geo")
async def geolocate_ip(
    request: Request,
    ip: str | None = Query(None, description="IP address (auto-detect if empty)"),
) -> dict:
    """Resolve IP to city/coords via free ip-api.com."""
    import httpx
    import ipaddress
    target = ip or ""
    if not target:
        forwarded = request.headers.get("x-forwarded-for", "")
        target = forwarded.split(",")[0].strip() if forwarded else (
            request.headers.get("x-real-ip", request.client.host if request.client else "")
        )
    # Validate IP and reject private/reserved ranges
    _fallback = {"city": "Москва", "lat": 55.7558, "lng": 37.6173, "zip": "101000"}
    try:
        addr = ipaddress.ip_address(target)
        if addr.is_private or addr.is_reserved or addr.is_loopback or addr.is_link_local:
            return _fallback
    except ValueError:
        return _fallback
    url = f"http://ip-api.com/json/{target}?fields=city,lat,lon,zip,regionName,country&lang=ru"
    async with httpx.AsyncClient(timeout=5) as c:
        r = await c.get(url)
    if r.status_code != 200:
        return _fallback
    data = r.json()
    return {
        "city": data.get("city", "Москва"),
        "lat": data.get("lat", 55.7558),
        "lng": data.get("lon", 37.6173),
        "zip": data.get("zip", ""),
        "region": data.get("regionName", ""),
    }
