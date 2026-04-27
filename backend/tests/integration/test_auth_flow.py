"""End-to-end auth flows against a real PostgreSQL + Redis.

Covers the contract our frontend depends on: register → verify issues
both tokens; login is blocked for unverified/blocked/wrong-password;
refresh-token rotation revokes the old one; logout revokes a refresh.
"""

from __future__ import annotations

import asyncio

import pytest

from tests.factories import _unique_email, make_user


pytestmark = pytest.mark.asyncio


async def test_register_to_verify_creates_user_and_returns_tokens(client, db):
    email = _unique_email("reg")
    resp = await client.post("/api/auth/register", json={
        "email": email, "password": "SecurePass1234",
        "name": "Test User",
    })
    assert resp.status_code == 200, resp.text

    from app.services.cache_service import cache_get
    pending = await cache_get(f"pending_reg:{email}")
    assert pending is not None, "register must stage the pending code in redis"
    code = pending["code"]

    resp = await client.post(
        "/api/auth/verify", json={"email": email, "code": code},
    )
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["access_token"]
    assert body["refresh_token"]

    from sqlalchemy import select
    from app.models.user import User
    found = await db.execute(select(User).where(User.email == email))
    user = found.scalar_one_or_none()
    assert user is not None and user.is_verified is True


async def test_login_success_returns_access_and_refresh(client, db):
    user = await make_user(db, password="Pwd12345!")
    resp = await client.post("/api/auth/login", json={
        "email": user.email, "password": "Pwd12345!",
    })
    assert resp.status_code == 200, resp.text
    body = resp.json()
    assert body["access_token"]
    assert body["refresh_token"]


async def test_login_wrong_password_returns_401(client, db):
    user = await make_user(db, password="CorrectPass1!")
    resp = await client.post("/api/auth/login", json={
        "email": user.email, "password": "WrongPass1!",
    })
    assert resp.status_code == 401


async def test_login_blocked_user_returns_403(client, db):
    user = await make_user(db, password="Pwd12345!", is_blocked=True)
    resp = await client.post("/api/auth/login", json={
        "email": user.email, "password": "Pwd12345!",
    })
    assert resp.status_code == 403


async def test_login_unverified_user_returns_403(client, db):
    user = await make_user(db, password="Pwd12345!", verified=False)
    resp = await client.post("/api/auth/login", json={
        "email": user.email, "password": "Pwd12345!",
    })
    assert resp.status_code == 403


async def test_refresh_rotates_tokens_and_revokes_old(client, db):
    user = await make_user(db, password="Pwd12345!")
    login = await client.post("/api/auth/login", json={
        "email": user.email, "password": "Pwd12345!",
    })
    old_refresh = login.json()["refresh_token"]

    refreshed = await client.post(
        "/api/auth/refresh", json={"refresh_token": old_refresh},
    )
    assert refreshed.status_code == 200
    assert refreshed.json()["refresh_token"] != old_refresh

    # Old token must now be revoked — a second rotation attempt must fail.
    reused = await client.post(
        "/api/auth/refresh", json={"refresh_token": old_refresh},
    )
    assert reused.status_code == 401


async def test_logout_revokes_refresh_token(client, db):
    user = await make_user(db, password="Pwd12345!")
    login = await client.post("/api/auth/login", json={
        "email": user.email, "password": "Pwd12345!",
    })
    refresh = login.json()["refresh_token"]

    out = await client.post("/api/auth/logout", json={"refresh_token": refresh})
    assert out.status_code == 200

    # After logout the refresh cannot be rotated.
    reused = await client.post(
        "/api/auth/refresh", json={"refresh_token": refresh},
    )
    assert reused.status_code == 401


async def test_concurrent_refresh_only_one_wins(client, db):
    """Two tabs refreshing the same refresh_token in parallel must not both
    issue a new pair — the conditional UPDATE serializes them.
    """
    user = await make_user(db, password="Pwd12345!")
    login = await client.post("/api/auth/login", json={
        "email": user.email, "password": "Pwd12345!",
    })
    refresh = login.json()["refresh_token"]

    results = await asyncio.gather(
        client.post("/api/auth/refresh", json={"refresh_token": refresh}),
        client.post("/api/auth/refresh", json={"refresh_token": refresh}),
    )
    statuses = sorted(r.status_code for r in results)
    assert statuses == [200, 401], statuses
