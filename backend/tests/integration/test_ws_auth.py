"""WebSocket handshake auth.

The core guarantee: a valid access token identifies exactly one existing,
non-blocked user; anything else returns None so `ws_chat` closes the
socket instead of routing messages to a ghost identity.
"""

from __future__ import annotations

import pytest

from app.api.ws import _get_user_from_token
from app.services.auth_service import create_access_token
from tests.factories import make_user

pytestmark = pytest.mark.asyncio


async def test_valid_token_resolves_to_user_id(db):
    user = await make_user(db)
    token = create_access_token(user.id)
    assert await _get_user_from_token(token) == user.id


async def test_invalid_token_returns_none():
    assert await _get_user_from_token("not-a-jwt") is None


async def test_token_for_unknown_user_returns_none():
    # Valid signature, but no such user exists in DB.
    ghost_token = create_access_token("00000000-0000-0000-0000-ffffffffffff")
    assert await _get_user_from_token(ghost_token) is None


async def test_blocked_user_cannot_open_ws(db):
    blocked = await make_user(db, is_blocked=True)
    token = create_access_token(blocked.id)
    assert await _get_user_from_token(token) is None
