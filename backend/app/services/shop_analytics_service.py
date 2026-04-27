"""Pro-centric shop analytics: revenue trend, top products, funnel, LTV."""

from __future__ import annotations

from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession


async def _revenue_trend(db: AsyncSession, days: int) -> list[dict]:
    rows = await db.execute(text("""
        SELECT DATE(created_at) AS day,
               COUNT(*) AS orders,
               COALESCE(SUM(total), 0) AS revenue
        FROM shop_orders
        WHERE payment_status = 'paid'
          AND created_at >= NOW() - make_interval(days => :d)
        GROUP BY DATE(created_at)
        ORDER BY day
    """), {"d": days})
    return [
        {"date": r.day.isoformat(), "orders": r.orders, "revenue": int(r.revenue)}
        for r in rows.fetchall()
    ]


async def _top_products(db: AsyncSession, days: int, limit: int = 10) -> list[dict]:
    rows = await db.execute(text("""
        SELECT p.id, p.title, p.slug,
               COALESCE(SUM(oi.quantity), 0) AS units,
               COALESCE(SUM(oi.total_price), 0) AS revenue,
               COALESCE(v.views, 0) AS views
        FROM shop_products p
        LEFT JOIN shop_order_items oi ON oi.product_id = p.id
        LEFT JOIN shop_orders o ON o.id = oi.order_id
          AND o.payment_status = 'paid'
          AND o.created_at >= NOW() - make_interval(days => :d)
        LEFT JOIN (
            SELECT product_id, COUNT(*) AS views
            FROM shop_product_views
            WHERE created_at >= NOW() - make_interval(days => :d)
            GROUP BY product_id
        ) v ON v.product_id = p.id
        GROUP BY p.id, p.title, p.slug, v.views
        HAVING COALESCE(SUM(oi.total_price), 0) > 0
            OR COALESCE(v.views, 0) > 0
        ORDER BY revenue DESC, views DESC
        LIMIT :lim
    """), {"d": days, "lim": limit})
    return [
        {
            "id": r.id, "title": r.title, "slug": r.slug,
            "units": int(r.units or 0),
            "revenue": int(r.revenue or 0),
            "views": int(r.views or 0),
        }
        for r in rows.fetchall()
    ]


async def _funnel(db: AsyncSession, days: int) -> dict:
    views_row = await db.execute(text("""
        SELECT COUNT(DISTINCT COALESCE(user_id, session_id)) AS v
        FROM shop_product_views
        WHERE created_at >= NOW() - make_interval(days => :d)
    """), {"d": days})
    carts_row = await db.execute(text("""
        SELECT COUNT(DISTINCT user_id) AS c
        FROM shop_cart_items
        WHERE added_at >= NOW() - make_interval(days => :d)
    """), {"d": days})
    paid_row = await db.execute(text("""
        SELECT COUNT(DISTINCT user_id) AS p
        FROM shop_orders
        WHERE payment_status = 'paid'
          AND created_at >= NOW() - make_interval(days => :d)
    """), {"d": days})
    views = int(views_row.scalar() or 0)
    carts = int(carts_row.scalar() or 0)
    paid = int(paid_row.scalar() or 0)
    return {
        "views": views, "carts": carts, "paid": paid,
        "view_to_cart_pct": round(carts * 100.0 / views, 1) if views else 0.0,
        "cart_to_paid_pct": round(paid * 100.0 / carts, 1) if carts else 0.0,
        "view_to_paid_pct": round(paid * 100.0 / views, 1) if views else 0.0,
    }


async def _pro_conversion(db: AsyncSession, days: int) -> dict:
    row = await db.execute(text("""
        WITH shop_users AS (
            SELECT DISTINCT user_id AS uid
            FROM shop_product_views
            WHERE user_id IS NOT NULL
              AND created_at >= NOW() - make_interval(days => :d)
            UNION
            SELECT DISTINCT user_id AS uid
            FROM shop_cart_items
            WHERE added_at >= NOW() - make_interval(days => :d)
        )
        SELECT
            COUNT(*) FILTER (WHERE uid IS NOT NULL) AS shop_visitors,
            COUNT(*) FILTER (
                WHERE uid IN (
                    SELECT id FROM users
                    WHERE subscription_plan = 'pro'
                      AND (pro_until IS NULL OR pro_until > NOW())
                )
            ) AS pro_visitors
        FROM shop_users
    """), {"d": days})
    r = row.fetchone()
    shop_v = int(r.shop_visitors or 0) if r else 0
    pro_v = int(r.pro_visitors or 0) if r else 0
    return {
        "shop_visitors": shop_v,
        "pro_visitors": pro_v,
        "pro_share_pct": round(pro_v * 100.0 / shop_v, 1) if shop_v else 0.0,
    }


async def _ltv(db: AsyncSession) -> dict:
    row = await db.execute(text("""
        SELECT
            COUNT(DISTINCT user_id) AS buyers,
            COALESCE(SUM(total), 0) AS revenue
        FROM shop_orders
        WHERE payment_status = 'paid'
    """))
    r = row.fetchone()
    buyers = int(r.buyers or 0) if r else 0
    revenue = int(r.revenue or 0) if r else 0
    return {
        "paying_users": buyers,
        "total_revenue": revenue,
        "avg_ltv": int(revenue / buyers) if buyers else 0,
    }


async def _abandoned_carts(db: AsyncSession) -> int:
    row = await db.execute(text("""
        SELECT COUNT(DISTINCT c.user_id) AS cnt
        FROM shop_cart_items c
        WHERE c.added_at >= NOW() - INTERVAL '7 days'
          AND c.added_at <= NOW() - INTERVAL '1 day'
          AND NOT EXISTS (
              SELECT 1 FROM shop_orders o
              WHERE o.user_id = c.user_id
                AND o.payment_status = 'paid'
                AND o.created_at >= c.added_at
          )
    """))
    return int(row.scalar() or 0)


async def build_shop_analytics(db: AsyncSession, days: int) -> dict:
    return {
        "period_days": days,
        "revenue_trend": await _revenue_trend(db, days),
        "top_products": await _top_products(db, days),
        "funnel": await _funnel(db, days),
        "pro_conversion": await _pro_conversion(db, days),
        "ltv": await _ltv(db),
        "abandoned_carts_7d": await _abandoned_carts(db),
    }
