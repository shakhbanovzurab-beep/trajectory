"""Analytics tracking: collect page views and serve admin stats."""

import re
import logging
from datetime import datetime, timedelta
from typing import Optional

from fastapi import APIRouter, Depends, Request
from pydantic import BaseModel, Field
from sqlalchemy import select, func, text, cast, Date
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_db
from app.models.page_view import PageView
from app.models.user import User
from app.services.auth_service import get_admin_user
from app.utils.rate_limit import limiter

logger = logging.getLogger(__name__)
router = APIRouter(tags=["analytics"])


# ── Collect endpoint (public, called by frontend) ─────────


class PageViewPayload(BaseModel):
    session_id: str = Field(max_length=64)
    path: str = Field(max_length=300)
    referrer: Optional[str] = Field(default=None, max_length=500)
    duration: Optional[float] = None
    # screen
    screen_width: Optional[int] = Field(default=None, ge=0, le=20000)
    screen_height: Optional[int] = Field(default=None, ge=0, le=20000)
    viewport_width: Optional[int] = Field(default=None, ge=0, le=20000)
    viewport_height: Optional[int] = Field(default=None, ge=0, le=20000)
    pixel_ratio: Optional[float] = Field(default=None, ge=0, le=10)
    # locale
    language: Optional[str] = Field(default=None, max_length=20)
    timezone: Optional[str] = Field(default=None, max_length=64)
    # network
    connection_type: Optional[str] = Field(default=None, max_length=32)
    # context
    is_pwa: Optional[str] = Field(default=None, max_length=16)
    theme: Optional[str] = Field(default=None, max_length=16)
    touch_support: Optional[str] = Field(default=None, max_length=16)
    cookies_enabled: Optional[str] = Field(default=None, max_length=16)
    do_not_track: Optional[str] = Field(default=None, max_length=16)
    # utm
    utm_source: Optional[str] = Field(default=None, max_length=100)
    utm_medium: Optional[str] = Field(default=None, max_length=100)
    utm_campaign: Optional[str] = Field(default=None, max_length=100)


_WINDOWS_VERSIONS = {"10.0": "10/11", "6.3": "8.1", "6.2": "8", "6.1": "7"}

_BROWSER_PATTERNS = [
    ("yabrowser", "Yandex Browser", r"yabrowser/([\d.]+)"),
    ("edg/", "Edge", r"edg/([\d.]+)"),
    ("opr/", "Opera", r"opr/([\d.]+)"),
    ("opera", "Opera", r"opr/([\d.]+)"),
    ("firefox", "Firefox", r"firefox/([\d.]+)"),
]


def _detect_device(ua_lower: str) -> str:
    if "tablet" in ua_lower or "ipad" in ua_lower:
        return "tablet"
    if "mobile" in ua_lower or ("android" in ua_lower and "mobile" in ua_lower):
        return "mobile"
    return "desktop"


def _detect_os(ua_lower: str) -> tuple[str | None, str | None, str | None]:
    """Returns (os_name, os_version, device_override_or_None)."""
    if "windows nt" in ua_lower:
        m = re.search(r"windows nt ([\d.]+)", ua_lower)
        ver = _WINDOWS_VERSIONS.get(m.group(1), m.group(1)) if m else None
        return "Windows", ver, None
    if "mac os x" in ua_lower or "macintosh" in ua_lower:
        m = re.search(r"mac os x ([\d_]+)", ua_lower)
        return "macOS", m.group(1).replace("_", ".") if m else None, None
    if "iphone" in ua_lower or "ipad" in ua_lower:
        m = re.search(r"os ([\d_]+)", ua_lower)
        ver = m.group(1).replace("_", ".") if m else None
        device = "tablet" if "ipad" in ua_lower else "mobile"
        return "iOS", ver, device
    if "android" in ua_lower:
        m = re.search(r"android ([\d.]+)", ua_lower)
        return "Android", m.group(1) if m else None, "mobile"
    if "linux" in ua_lower:
        return "Linux", None, None
    return None, None, None


def _detect_browser(ua_lower: str) -> tuple[str | None, str | None]:
    for keyword, name, pattern in _BROWSER_PATTERNS:
        if keyword in ua_lower:
            m = re.search(pattern, ua_lower)
            return name, m.group(1) if m else None
    if "chrome" in ua_lower and "safari" in ua_lower:
        m = re.search(r"chrome/([\d.]+)", ua_lower)
        return "Chrome", m.group(1) if m else None
    if "safari" in ua_lower:
        m = re.search(r"version/([\d.]+)", ua_lower)
        return "Safari", m.group(1) if m else None
    return None, None


def _parse_ua(ua: str) -> dict:
    """Simple user-agent parser without dependencies."""
    if not ua:
        return {"browser": None, "browser_version": None, "os": None, "os_version": None, "device_type": "desktop"}

    ua_lower = ua.lower()
    device = _detect_device(ua_lower)
    os_name, os_ver, device_override = _detect_os(ua_lower)
    browser, browser_ver = _detect_browser(ua_lower)

    return {
        "browser": browser,
        "browser_version": browser_ver,
        "os": os_name,
        "os_version": os_ver,
        "device_type": device_override or device,
    }


@router.post("/collect")
@limiter.limit("30/minute")
async def collect_page_view(
    request: Request,
    payload: PageViewPayload,
    db: AsyncSession = Depends(get_db),
):
    """Collect a page view event from the frontend."""
    ua = request.headers.get("user-agent", "")
    parsed = _parse_ua(ua)

    # Get real IP (behind nginx proxy)
    ip = request.headers.get(
        "x-forwarded-for", request.headers.get("x-real-ip", request.client.host if request.client else None)
    )
    if ip and "," in ip:
        ip = ip.split(",")[0].strip()

    # Try to get user_id from token
    user_id = None
    auth = request.headers.get("authorization", "")
    if auth.startswith("Bearer "):
        try:
            from app.services.auth_service import decode_token

            user_id = decode_token(auth.split(" ")[1])
        except Exception as exc:
            logger.debug("Failed to decode token from analytics request", exc_info=exc)

    pv = PageView(
        session_id=payload.session_id,
        user_id=user_id,
        path=payload.path,
        referrer=payload.referrer,
        duration=payload.duration,
        user_agent=ua,
        browser=parsed["browser"],
        browser_version=parsed["browser_version"],
        os=parsed["os"],
        os_version=parsed["os_version"],
        device_type=parsed["device_type"],
        screen_width=payload.screen_width,
        screen_height=payload.screen_height,
        viewport_width=payload.viewport_width,
        viewport_height=payload.viewport_height,
        pixel_ratio=payload.pixel_ratio,
        language=payload.language,
        timezone=payload.timezone,
        connection_type=payload.connection_type,
        ip_address=ip,
        is_pwa=payload.is_pwa,
        theme=payload.theme,
        touch_support=payload.touch_support,
        cookies_enabled=payload.cookies_enabled,
        do_not_track=payload.do_not_track,
        utm_source=payload.utm_source,
        utm_medium=payload.utm_medium,
        utm_campaign=payload.utm_campaign,
    )
    db.add(pv)
    await db.commit()
    return {"ok": True}


# ── Admin analytics endpoints ─────────────────────────────


async def _query_summary(db: AsyncSession, since: datetime) -> dict:
    total_views = (
        await db.execute(select(func.count()).select_from(PageView).where(PageView.timestamp >= since))
    ).scalar() or 0
    unique_sessions = (
        await db.execute(select(func.count(func.distinct(PageView.session_id))).where(PageView.timestamp >= since))
    ).scalar() or 0
    unique_users = (
        await db.execute(
            select(func.count(func.distinct(PageView.user_id))).where(
                PageView.timestamp >= since, PageView.user_id.isnot(None)
            )
        )
    ).scalar() or 0
    today_start = datetime.utcnow().replace(hour=0, minute=0, second=0, microsecond=0)
    today_views = (
        await db.execute(select(func.count()).select_from(PageView).where(PageView.timestamp >= today_start))
    ).scalar() or 0
    today_sessions = (
        await db.execute(
            select(func.count(func.distinct(PageView.session_id))).where(PageView.timestamp >= today_start)
        )
    ).scalar() or 0
    return {
        "total_views": total_views,
        "unique_sessions": unique_sessions,
        "unique_users": unique_users,
        "today_views": today_views,
        "today_sessions": today_sessions,
    }


async def _query_grouped(db: AsyncSession, column, since: datetime, limit: int = 10) -> list:
    return (
        await db.execute(
            select(column, func.count().label("cnt"))
            .where(PageView.timestamp >= since, column.isnot(None))
            .group_by(column)
            .order_by(func.count().desc())
            .limit(limit)
        )
    ).all()


async def _query_engagement(db: AsyncSession, since: datetime) -> tuple[float, float]:
    avg_duration = (
        await db.execute(
            select(func.avg(PageView.duration)).where(
                PageView.timestamp >= since, PageView.duration.isnot(None), PageView.duration > 0
            )
        )
    ).scalar()
    session_counts = (
        await db.execute(
            select(func.count(func.distinct(PageView.session_id))).where(PageView.timestamp >= since)
        )
    ).scalar() or 1
    single_page = (
        await db.execute(
            select(func.count()).select_from(
                select(PageView.session_id)
                .where(PageView.timestamp >= since)
                .group_by(PageView.session_id)
                .having(func.count() == 1)
                .subquery()
            )
        )
    ).scalar() or 0
    bounce_rate = round((single_page / max(session_counts, 1)) * 100, 1)
    return avg_duration, bounce_rate


async def _query_detail_stats(db: AsyncSession, since: datetime) -> dict:
    views_per_day = (await db.execute(
        select(cast(PageView.timestamp, Date).label("date"), func.count().label("views"),
               func.count(func.distinct(PageView.session_id)).label("sessions"))
        .where(PageView.timestamp >= since)
        .group_by(cast(PageView.timestamp, Date)).order_by(cast(PageView.timestamp, Date))
    )).all()

    devices = (await db.execute(
        select(PageView.device_type, func.count().label("cnt"))
        .where(PageView.timestamp >= since, PageView.device_type.isnot(None))
        .group_by(PageView.device_type).order_by(func.count().desc())
    )).all()

    screens = (await db.execute(
        select(func.concat(PageView.screen_width, text("'x'"), PageView.screen_height).label("resolution"),
               func.count().label("cnt"))
        .where(PageView.timestamp >= since, PageView.screen_width.isnot(None))
        .group_by(PageView.screen_width, PageView.screen_height).order_by(func.count().desc()).limit(10)
    )).all()

    referrers = (await db.execute(
        select(PageView.referrer, func.count().label("cnt"))
        .where(PageView.timestamp >= since, PageView.referrer.isnot(None), PageView.referrer != "")
        .group_by(PageView.referrer).order_by(func.count().desc()).limit(15)
    )).all()

    hourly = (await db.execute(
        select(func.extract("hour", PageView.timestamp).label("hour"), func.count().label("cnt"))
        .where(PageView.timestamp >= since)
        .group_by(func.extract("hour", PageView.timestamp)).order_by(func.extract("hour", PageView.timestamp))
    )).all()

    return {
        "views_per_day": [{"date": str(r.date), "views": r.views, "sessions": r.sessions} for r in views_per_day],
        "devices": [{"type": r.device_type, "count": r.cnt} for r in devices],
        "screens": [{"resolution": r.resolution, "count": r.cnt} for r in screens],
        "referrers": [{"url": r.referrer, "count": r.cnt} for r in referrers],
        "hourly": [{"hour": int(r.hour), "count": r.cnt} for r in hourly],
    }


@router.get("/admin/analytics")
async def admin_analytics(
    days: int = 30,
    admin: User = Depends(get_admin_user),
    db: AsyncSession = Depends(get_db),
):
    """Full analytics data for admin dashboard."""
    since = datetime.utcnow() - timedelta(days=days)

    summary = await _query_summary(db, since)
    avg_duration, bounce_rate = await _query_engagement(db, since)
    summary["avg_duration"] = round(avg_duration, 1) if avg_duration else 0
    summary["bounce_rate"] = bounce_rate

    grouped = {
        "top_pages": ("path", await _query_grouped(db, PageView.path, since, 20)),
        "browsers": ("name", await _query_grouped(db, PageView.browser, since)),
        "os": ("name", await _query_grouped(db, PageView.os, since)),
        "languages": ("lang", await _query_grouped(db, PageView.language, since)),
        "timezones": ("tz", await _query_grouped(db, PageView.timezone, since)),
        "pwa": ("mode", await _query_grouped(db, PageView.is_pwa, since)),
        "themes": ("theme", await _query_grouped(db, PageView.theme, since)),
        "connections": ("type", await _query_grouped(db, PageView.connection_type, since)),
        "utm": ("source", await _query_grouped(db, PageView.utm_source, since)),
        "ips": ("ip", await _query_grouped(db, PageView.ip_address, since, 20)),
    }

    detail = await _query_detail_stats(db, since)

    result = {"summary": summary, **detail}
    for key, (label, rows) in grouped.items():
        result[key] = [{label: r[0], "count": r[1]} for r in rows]
    return result
