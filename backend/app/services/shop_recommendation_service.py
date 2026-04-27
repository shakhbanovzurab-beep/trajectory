"""Shop recommendation service — hybrid (embedding + collaborative + behavioral)."""

from __future__ import annotations

import logging
from datetime import datetime, timedelta

from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.shop import ShopProduct
from app.services.cache_service import cache_get, cache_set
from app.services.shop_catalog_service import _enrich_products

logger = logging.getLogger(__name__)

_RECS_TTL = 900       # 15 min
_RELATED_TTL = 3600   # 1 hour
_TRENDING_TTL = 1800  # 30 min
_RECENT_TTL = 300     # 5 min


# ---------------------------------------------------------------------------
# Public API
# ---------------------------------------------------------------------------

async def get_personalized_recommendations(
    db: AsyncSession, user_id: str, limit: int = 12,
) -> list[dict]:
    """Embedding similarity + view-history boost + MMR diversity."""
    cache_key = f"shop_recs:{user_id}:{limit}"
    cached = await cache_get(cache_key)
    if cached:
        return cached

    candidates = await _embedding_candidates(db, user_id, limit * 3)
    if not candidates:
        result = await _popular_enriched(db, limit)
        await cache_set(cache_key, result, _RECS_TTL)
        return result

    boosts = await _user_category_boosts(db, user_id)
    scored = _apply_behavioral_scoring(candidates, boosts)
    selected = _mmr_rerank(scored, limit, lambda_param=0.7)
    result = await _load_full_products(db, [s["id"] for s in selected])
    await cache_set(cache_key, result, _RECS_TTL)
    return result


async def get_related_products(
    db: AsyncSession, product_id: str, limit: int = 8,
) -> list[dict]:
    """Content-based: embedding cosine similarity."""
    cache_key = f"shop_related:{product_id}"
    cached = await cache_get(cache_key)
    if cached:
        return cached[:limit]

    rows = await db.execute(
        text("""
            SELECT p2.id
            FROM shop_products p1, shop_products p2
            WHERE p1.id = :pid AND p2.id != :pid
              AND p2.is_active = true
              AND p2.embedding IS NOT NULL AND p1.embedding IS NOT NULL
            ORDER BY p2.embedding <=> p1.embedding ASC
            LIMIT :lim
        """),
        {"pid": product_id, "lim": limit},
    )
    result = await _load_full_products(db, [r.id for r in rows.fetchall()])
    await cache_set(cache_key, result, _RELATED_TTL)
    return result


async def get_also_bought(
    db: AsyncSession, product_id: str, limit: int = 8,
) -> list[dict]:
    """Collaborative filtering: co-purchase frequency."""
    cache_key = f"shop_also_bought:{product_id}"
    cached = await cache_get(cache_key)
    if cached:
        return cached[:limit]

    rows = await db.execute(
        text("""
            SELECT p.id, COUNT(*) AS co_count
            FROM shop_order_items oi1
            JOIN shop_order_items oi2
              ON oi1.order_id = oi2.order_id AND oi2.product_id != :pid
            JOIN shop_products p
              ON p.id = oi2.product_id AND p.is_active = true
            WHERE oi1.product_id = :pid
            GROUP BY p.id
            ORDER BY co_count DESC
            LIMIT :lim
        """),
        {"pid": product_id, "lim": limit},
    )
    result = await _load_full_products(db, [r.id for r in rows.fetchall()])
    await cache_set(cache_key, result, _RELATED_TTL)
    return result


async def get_recently_viewed(
    db: AsyncSession, user_id: str, limit: int = 12,
) -> list[dict]:
    """Most recently viewed products (deduplicated, newest first)."""
    cache_key = f"shop_recent:{user_id}"
    cached = await cache_get(cache_key)
    if cached:
        return cached[:limit]

    rows = await db.execute(
        text("""
            SELECT DISTINCT ON (v.product_id)
                   v.product_id AS id, v.created_at
            FROM shop_product_views v
            JOIN shop_products p ON p.id = v.product_id AND p.is_active = true
            WHERE v.user_id = :uid
            ORDER BY v.product_id, v.created_at DESC
        """),
        {"uid": user_id},
    )
    all_rows = sorted(rows.fetchall(), key=lambda r: r.created_at, reverse=True)
    product_ids = [r.id for r in all_rows[:limit]]
    result = await _load_full_products(db, product_ids)
    await cache_set(cache_key, result, _RECENT_TTL)
    return result


async def get_trending_products(
    db: AsyncSession, limit: int = 12,
) -> list[dict]:
    """Trending: weighted combo of recent views (7d) and purchase count."""
    cache_key = "shop_trending"
    cached = await cache_get(cache_key)
    if cached:
        return cached[:limit]

    cutoff = datetime.utcnow() - timedelta(days=7)
    rows = await db.execute(
        text("""
            SELECT p.id
            FROM shop_products p
            LEFT JOIN shop_product_views v
              ON v.product_id = p.id AND v.created_at > :cutoff
            WHERE p.is_active = true
            GROUP BY p.id, p.purchase_count
            ORDER BY (COUNT(v.id) * 0.3 + p.purchase_count * 0.7) DESC
            LIMIT :lim
        """),
        {"cutoff": cutoff, "lim": limit},
    )
    result = await _load_full_products(db, [r.id for r in rows.fetchall()])
    await cache_set(cache_key, result, _TRENDING_TTL)
    return result


# ---------------------------------------------------------------------------
# Internal: candidate generation
# ---------------------------------------------------------------------------

async def _embedding_candidates(
    db: AsyncSession, user_id: str, limit: int,
) -> list[dict]:
    """Vector search: products closest to user embedding."""
    check = await db.execute(
        text("SELECT embedding FROM users WHERE id = :uid"), {"uid": user_id},
    )
    user_row = check.fetchone()
    if not user_row or user_row.embedding is None:
        return []

    rows = await db.execute(
        text("""
            SELECT id, category_id,
                   embedding <=> (SELECT embedding FROM users WHERE id = :uid) AS dist
            FROM shop_products
            WHERE is_active = true AND embedding IS NOT NULL
            ORDER BY dist ASC
            LIMIT :lim
        """),
        {"uid": user_id, "lim": limit},
    )
    return [
        {
            "id": r.id,
            "category_id": r.category_id,
            "similarity": max(0.0, 1.0 - float(r.dist)),
        }
        for r in rows.fetchall()
    ]


# ---------------------------------------------------------------------------
# Internal: scoring & diversity
# ---------------------------------------------------------------------------

async def _user_category_boosts(
    db: AsyncSession, user_id: str,
) -> dict[str, float]:
    """Category affinity from last 30 days of view history."""
    cutoff = datetime.utcnow() - timedelta(days=30)
    rows = await db.execute(
        text("""
            SELECT p.category_id, COUNT(*) AS cnt
            FROM shop_product_views v
            JOIN shop_products p ON p.id = v.product_id
            WHERE v.user_id = :uid AND v.created_at > :cutoff
            GROUP BY p.category_id
            ORDER BY cnt DESC
        """),
        {"uid": user_id, "cutoff": cutoff},
    )
    counts = {r.category_id: r.cnt for r in rows.fetchall()}
    if not counts:
        return {}
    peak = max(counts.values())
    return {cid: cnt / peak for cid, cnt in counts.items()}


def _apply_behavioral_scoring(
    candidates: list[dict], category_boosts: dict[str, float],
) -> list[dict]:
    """Blend embedding similarity (70%) with category affinity (30%)."""
    for c in candidates:
        cat_boost = category_boosts.get(c["category_id"], 0.0)
        c["score"] = 0.7 * c["similarity"] + 0.3 * cat_boost
    candidates.sort(key=lambda x: x["score"], reverse=True)
    return candidates


def _mmr_rerank(
    candidates: list[dict], k: int, lambda_param: float = 0.7,
) -> list[dict]:
    """Maximal Marginal Relevance — balance relevance vs category diversity."""
    if len(candidates) <= k:
        return candidates

    selected: list[dict] = [candidates[0]]
    remaining = list(candidates[1:])

    while len(selected) < k and remaining:
        best_idx, best_mmr = 0, -1.0
        for i, cand in enumerate(remaining):
            redundancy = _category_redundancy(cand, selected)
            mmr = lambda_param * cand["score"] - (1 - lambda_param) * redundancy
            if mmr > best_mmr:
                best_mmr = mmr
                best_idx = i
        selected.append(remaining.pop(best_idx))

    return selected


def _category_redundancy(candidate: dict, selected: list[dict]) -> float:
    """Fraction of already-selected items sharing the same category."""
    cat = candidate["category_id"]
    same = sum(1 for s in selected if s["category_id"] == cat)
    return same / max(len(selected), 1)


# ---------------------------------------------------------------------------
# Internal: enrichment helpers
# ---------------------------------------------------------------------------

async def _load_full_products(
    db: AsyncSession, product_ids: list[str],
) -> list[dict]:
    """Load ORM objects + images/categories, preserving ranking order."""
    if not product_ids:
        return []
    rows = await db.execute(
        select(ShopProduct).where(ShopProduct.id.in_(product_ids))
    )
    enriched = await _enrich_products(db, rows.scalars().all())
    order = {pid: idx for idx, pid in enumerate(product_ids)}
    enriched.sort(key=lambda p: order.get(p["id"], 999))
    return enriched


async def _popular_enriched(db: AsyncSession, limit: int) -> list[dict]:
    """Cold-start fallback: top products by purchase count with full data."""
    rows = await db.execute(
        select(ShopProduct)
        .where(ShopProduct.is_active.is_(True))
        .order_by(ShopProduct.purchase_count.desc())
        .limit(limit)
    )
    return await _enrich_products(db, rows.scalars().all())
