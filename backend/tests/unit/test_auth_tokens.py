"""JWT access/reset-token helpers.

Broken signing, expiry, or purpose-check on reset tokens would silently
let attackers mint their own tokens, so each guarantee gets an explicit
test.
"""

from __future__ import annotations

from datetime import timedelta

import jwt
import pytest
from freezegun import freeze_time

from app.services import auth_service
from app.services.auth_service import (
    ALGORITHM,
    SECRET_KEY,
    create_access_token,
    create_reset_token,
    decode_reset_token,
    decode_token,
)


def test_access_token_payload_has_sub_exp_type():
    token = create_access_token("user-1")
    payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    assert payload["sub"] == "user-1"
    assert payload["type"] == "access"
    assert isinstance(payload["exp"], int)


def test_decode_token_accepts_freshly_issued():
    token = create_access_token("user-xyz")
    assert decode_token(token) == "user-xyz"


def test_decode_token_rejects_wrong_signature():
    # Sign with a different secret — decode must refuse.
    evil = jwt.encode({"sub": "user-1", "exp": 9999999999}, "wrong", algorithm="HS256")
    assert decode_token(evil) is None


def test_decode_token_rejects_expired():
    with freeze_time("2026-04-01 12:00:00"):
        token = create_access_token("user-exp")
    # Well past access TTL: default 7 days is 10080 min; jump a year forward.
    with freeze_time("2027-04-01 12:00:00"):
        assert decode_token(token) is None


def test_reset_token_carries_purpose_claim():
    token = create_reset_token("u-1")
    payload = jwt.decode(token, SECRET_KEY, algorithms=[ALGORITHM])
    assert payload["purpose"] == "password_reset"
    assert payload["sub"] == "u-1"
    assert payload["jti"]


@pytest.mark.asyncio
async def test_decode_reset_token_rejects_wrong_purpose(monkeypatch):
    # A token without purpose=password_reset must not unlock reset flow.
    import uuid

    from datetime import datetime, timezone

    bogus = jwt.encode(
        {
            "sub": "u-1",
            "purpose": "access",  # wrong purpose
            "jti": uuid.uuid4().hex,
            "exp": datetime.now(timezone.utc) + timedelta(minutes=15),
        },
        SECRET_KEY, algorithm=ALGORITHM,
    )
    _stub_cache(monkeypatch)
    assert await decode_reset_token(bogus) is None


@pytest.mark.asyncio
async def test_decode_reset_token_is_single_use(monkeypatch):
    _stub_cache(monkeypatch)
    token = create_reset_token("u-2")
    assert await decode_reset_token(token) == "u-2"
    # Same token, second call → already marked used in cache.
    assert await decode_reset_token(token) is None


def _stub_cache(monkeypatch: pytest.MonkeyPatch) -> None:
    """In-memory replacement for redis-backed single-use tracking."""
    store: dict = {}

    async def _get(key: str):
        return store.get(key)

    async def _set(key: str, value, ttl: int = 300) -> None:
        store[key] = value

    from app.services import cache_service

    monkeypatch.setattr(cache_service, "cache_get", _get)
    monkeypatch.setattr(cache_service, "cache_set", _set)
    # auth_service binds these via `from ... import` inside the function body,
    # so monkeypatching the module attribute is enough.
    assert auth_service  # silence unused-import
