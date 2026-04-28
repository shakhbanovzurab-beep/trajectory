"""Cross-user (IDOR) regression tests across the major user-scoped domains.

Trajectory enforces tenancy at the code level (WHERE user_id = current_user)
rather than with row-level security or separate schemas, so these tests
are the main automated guard against "user B can read/modify A's data"
bugs — historically the largest class of silent vulnerabilities in
multi-tenant SaaS.
"""

from __future__ import annotations

import pytest

from app.services.auth_service import create_access_token
from tests.factories import make_user

pytestmark = pytest.mark.asyncio


def _auth(user_id: str) -> dict:
    return {"Authorization": f"Bearer {create_access_token(user_id)}"}


# ── Direct Messages ────────────────────────────────────────────────


async def test_dm_conversation_invisible_to_third_user(client, db):
    """User C must not see messages exchanged between A and B."""
    # /api/dm/* requires Pro (see router.py include_router guard).
    a = await make_user(db, is_pro=True)
    b = await make_user(db, is_pro=True)
    c = await make_user(db, is_pro=True)

    sent = await client.post(
        f"/api/dm/messages/{b.id}",
        json={"text": "secret"},
        headers=_auth(a.id),
    )
    assert sent.status_code == 200, sent.text

    # B sees the message.
    their = await client.get(
        f"/api/dm/messages/{a.id}", headers=_auth(b.id),
    )
    assert their.status_code == 200
    assert any(m["text"] == "secret" for m in their.json())

    # C's view of "the conversation with A" must be empty.
    eavesdrop = await client.get(
        f"/api/dm/messages/{a.id}", headers=_auth(c.id),
    )
    assert eavesdrop.status_code == 200
    assert eavesdrop.json() == []


async def test_dm_delete_rejects_non_sender(client, db):
    a = await make_user(db, is_pro=True)
    b = await make_user(db, is_pro=True)
    sent = await client.post(
        f"/api/dm/messages/{b.id}",
        json={"text": "mine"},
        headers=_auth(a.id),
    )
    message_id = sent.json()["id"]

    attempt = await client.delete(
        f"/api/dm/messages/{message_id}", headers=_auth(b.id),
    )
    assert attempt.status_code == 403


# ── Saved searches ──────────────────────────────────────────────────


async def test_saved_search_list_is_user_scoped(client, db):
    a = await make_user(db)
    b = await make_user(db)
    created = await client.post(
        "/api/saved-searches",
        json={"name": "Py remote", "filters": {"skill": "python"}},
        headers=_auth(a.id),
    )
    assert created.status_code == 200, created.text

    b_list = await client.get("/api/saved-searches", headers=_auth(b.id))
    assert b_list.status_code == 200
    assert b_list.json() == []


async def test_saved_search_delete_other_owner_is_404(client, db):
    a = await make_user(db)
    b = await make_user(db)
    created = await client.post(
        "/api/saved-searches",
        json={"name": "Go", "filters": {}},
        headers=_auth(a.id),
    )
    search_id = created.json()["id"]

    resp = await client.delete(
        f"/api/saved-searches/{search_id}", headers=_auth(b.id),
    )
    assert resp.status_code == 404


# ── Favorites (per-user vacancy bookmark) ──────────────────────────


async def test_favorite_lists_are_independent(client, db):
    import uuid
    from datetime import datetime

    from app.models.vacancy import Vacancy

    a = await make_user(db)
    b = await make_user(db)

    # Minimal vacancy row so the FK on favorite_vacancies resolves.
    vacancy = Vacancy(
        id=f"v-{uuid.uuid4().hex[:10]}",
        title="Test", company="TestCo", area="Remote",
        url="https://example.test/v",
        published_at=datetime(2030, 1, 1),
        experience="noExperience",
        key_skills=[], direction="DS",
    )
    db.add(vacancy)
    await db.commit()

    resp = await client.post(
        f"/api/favorites/{vacancy.id}", headers=_auth(a.id),
    )
    assert resp.status_code in (200, 201), resp.text

    b_ids = await client.get("/api/favorites/ids", headers=_auth(b.id))
    assert b_ids.status_code == 200
    assert b_ids.json() == []

    a_ids = await client.get("/api/favorites/ids", headers=_auth(a.id))
    assert a_ids.status_code == 200
    assert vacancy.id in a_ids.json()


# ── Shop cart + wishlist ────────────────────────────────────────────


async def test_shop_cart_is_user_scoped(client, db):
    from tests.factories import make_product

    a = await make_user(db)
    b = await make_user(db)
    product = await make_product(db, stock=5)
    await client.post(
        "/api/shop/cart",
        json={"product_id": product.id, "quantity": 2},
        headers=_auth(a.id),
    )

    b_cart = await client.get("/api/shop/cart", headers=_auth(b.id))
    assert b_cart.status_code == 200
    assert b_cart.json()["items"] == []


# ── Calendar events ─────────────────────────────────────────────────


async def test_calendar_event_invisible_to_other_user(client, db):
    a = await make_user(db)
    b = await make_user(db)
    created = await client.post(
        "/api/calendar/events",
        json={
            "title": "A's secret meeting",
            "start_at": "2030-01-01T10:00:00Z",
            "end_at": "2030-01-01T11:00:00Z",
        },
        headers=_auth(a.id),
    )
    assert created.status_code in (200, 201), created.text

    b_events = await client.get(
        "/api/calendar/events?start=2030-01-01&end=2030-01-02",
        headers=_auth(b.id),
    )
    assert b_events.status_code == 200
    assert all(
        e.get("title") != "A's secret meeting" for e in b_events.json()
    )


async def test_calendar_event_update_by_non_owner_is_404(client, db):
    a = await make_user(db)
    b = await make_user(db)
    created = await client.post(
        "/api/calendar/events",
        json={
            "title": "A's only",
            "start_at": "2030-02-01T10:00:00Z",
            "end_at": "2030-02-01T11:00:00Z",
        },
        headers=_auth(a.id),
    )
    event_id = created.json()["id"]

    attempt = await client.put(
        f"/api/calendar/events/{event_id}",
        json={"title": "hacked"},
        headers=_auth(b.id),
    )
    assert attempt.status_code in (403, 404)


# ── Anonymous reject matrix ─────────────────────────────────────────


@pytest.mark.parametrize(
    "method,path",
    [
        ("GET", "/api/auth/me"),
        ("GET", "/api/favorites"),
        ("GET", "/api/saved-searches"),
        ("GET", "/api/shop/cart"),
        ("GET", "/api/calendar/events"),
        ("GET", "/api/shop/orders"),
    ],
)
async def test_protected_endpoints_reject_anonymous(client, method, path):
    resp = await client.request(method, path)
    assert resp.status_code in (401, 403), (
        f"{method} {path} should block anonymous access, got {resp.status_code}"
    )


# ── Admin vs employer gates (defense in depth) ──────────────────────


async def test_employer_routes_reject_regular_user(client, db):
    user = await make_user(db, is_employer=False)
    resp = await client.get("/api/employer/vacancies", headers=_auth(user.id))
    assert resp.status_code == 403


async def test_employer_routes_accept_employer(client, db):
    employer = await make_user(db, is_employer=True)
    resp = await client.get(
        "/api/employer/vacancies", headers=_auth(employer.id),
    )
    assert resp.status_code in (200, 404)
