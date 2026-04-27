"""Public shop endpoints (no auth): sitemap for SEO crawlers."""

from __future__ import annotations

from datetime import datetime, timezone

from fastapi import APIRouter, Depends
from fastapi.responses import Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import settings
from app.database import get_db
from app.models.shop import ShopCategory, ShopProduct

router = APIRouter(prefix="/shop", tags=["shop-public"])


def _xml_escape(value: str) -> str:
    return (
        value.replace("&", "&amp;")
        .replace("<", "&lt;")
        .replace(">", "&gt;")
        .replace('"', "&quot;")
        .replace("'", "&apos;")
    )


def _fmt_lastmod(value: datetime | None) -> str:
    if value is None:
        return datetime.now(timezone.utc).date().isoformat()
    return value.date().isoformat()


def _url_entry(loc: str, lastmod: str, changefreq: str, priority: str) -> str:
    return (
        "<url>"
        f"<loc>{_xml_escape(loc)}</loc>"
        f"<lastmod>{lastmod}</lastmod>"
        f"<changefreq>{changefreq}</changefreq>"
        f"<priority>{priority}</priority>"
        "</url>"
    )


def _site_origin() -> str:
    origin = getattr(settings, "public_site_url", None) or "https://datrix.tech"
    return origin.rstrip("/")


async def _collect_urls(db: AsyncSession) -> list[str]:
    origin = _site_origin()
    today = datetime.now(timezone.utc).date().isoformat()
    urls = [_url_entry(f"{origin}/shop", today, "daily", "0.9")]

    cat_stmt = select(ShopCategory).where(ShopCategory.is_active.is_(True))
    for cat in (await db.execute(cat_stmt)).scalars().all():
        urls.append(_url_entry(
            f"{origin}/shop/category/{cat.slug}",
            _fmt_lastmod(cat.updated_at),
            "weekly",
            "0.7",
        ))

    prod_stmt = select(ShopProduct).where(ShopProduct.is_active.is_(True))
    for prod in (await db.execute(prod_stmt)).scalars().all():
        urls.append(_url_entry(
            f"{origin}/shop/product/{prod.slug}",
            _fmt_lastmod(prod.updated_at),
            "weekly",
            "0.8",
        ))
    return urls


@router.get("/sitemap.xml", include_in_schema=False)
async def shop_sitemap(db: AsyncSession = Depends(get_db)) -> Response:
    urls = await _collect_urls(db)
    body = (
        '<?xml version="1.0" encoding="UTF-8"?>'
        '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
        + "".join(urls)
        + "</urlset>"
    )
    return Response(content=body, media_type="application/xml")
