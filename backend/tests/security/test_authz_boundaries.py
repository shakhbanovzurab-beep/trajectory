"""Authorization boundaries: anonymous → 401, cross-tenant → 404,
non-admin → 403 on admin routes, non-pro → 402 on Pro-only routes.

Multi-tenancy in Trajectory is row-level (WHERE user_id = current_user),
not schema-level, so these checks are the main safety net against
IDOR-style leaks.
"""

from __future__ import annotations

import pytest

from app.services.auth_service import create_access_token
from tests.factories import make_product, make_user
from app.services.shop_cart_service import add_to_cart
from app.services.shop_order_service import create_order_from_cart

pytestmark = pytest.mark.asyncio


def _auth(user_id: str) -> dict:
    return {"Authorization": f"Bearer {create_access_token(user_id)}"}


async def test_me_endpoint_rejects_anonymous(client):
    resp = await client.get("/api/auth/me")
    assert resp.status_code in (401, 403)


async def test_me_endpoint_accepts_valid_token(client, db):
    user = await make_user(db)
    resp = await client.get("/api/auth/me", headers=_auth(user.id))
    assert resp.status_code == 200
    assert resp.json()["email"] == user.email


async def test_cross_user_order_leak_is_blocked(client, db):
    """User B must not be able to fetch user A's order detail."""
    user_a = await make_user(db)
    user_b = await make_user(db)
    product = await make_product(db, stock=5)
    await add_to_cart(db, user_a.id, product.id, quantity=1)
    order = await create_order_from_cart(db, user_a.id, shipping_method="digital")

    resp = await client.get(
        f"/api/shop/orders/{order['id']}", headers=_auth(user_b.id),
    )
    # 404 (not 403) avoids leaking existence of the order to user B.
    assert resp.status_code == 404


async def test_owner_can_read_their_own_order(client, db):
    user = await make_user(db)
    product = await make_product(db, stock=5)
    await add_to_cart(db, user.id, product.id, quantity=1)
    order = await create_order_from_cart(db, user.id, shipping_method="digital")

    resp = await client.get(
        f"/api/shop/orders/{order['id']}", headers=_auth(user.id),
    )
    assert resp.status_code == 200
    assert resp.json()["id"] == order["id"]


async def test_channels_require_pro_subscription(client, db):
    """Free users hit the Pro-gate on /channels/*; Pro users pass through."""
    free = await make_user(db, is_pro=False)
    pro = await make_user(db, is_pro=True)

    free_resp = await client.get(
        "/api/channels", headers=_auth(free.id), follow_redirects=False,
    )
    assert free_resp.status_code == 402, free_resp.text

    pro_resp = await client.get(
        "/api/channels", headers=_auth(pro.id), follow_redirects=False,
    )
    assert pro_resp.status_code in (200, 404)


async def test_admin_routes_reject_regular_user(client, db):
    user = await make_user(db, is_admin=False)
    resp = await client.get(
        "/api/admin/users?page=1&limit=10", headers=_auth(user.id),
    )
    assert resp.status_code == 403


async def test_admin_routes_accept_admin(client, db):
    admin = await make_user(db, is_admin=True)
    resp = await client.get(
        "/api/admin/users?page=1&limit=10", headers=_auth(admin.id),
    )
    assert resp.status_code == 200
