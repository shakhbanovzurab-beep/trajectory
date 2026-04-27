"""CSRF state + PKCE verifier flow.

Uses fakeredis so tests don't need a real server. The module reads Redis via
``app.services.cache_service.get_redis`` — we inject a fake handle there.
"""

from __future__ import annotations

import hashlib

import fakeredis.aioredis
import pytest

from app.services import cache_service
from app.services.oauth import state_store
from app.services.oauth.state_store import InvalidStateError


@pytest.fixture(autouse=True)
def _stub_redis(monkeypatch: pytest.MonkeyPatch) -> None:
    fake = fakeredis.aioredis.FakeRedis(decode_responses=True)
    monkeypatch.setattr(cache_service, "_redis", fake)
    yield
    monkeypatch.setattr(cache_service, "_redis", None)


def test_code_challenge_is_base64url_sha256():
    verifier = state_store.new_code_verifier()
    challenge = state_store.code_challenge_for(verifier)
    raw = hashlib.sha256(verifier.encode()).digest()
    from base64 import urlsafe_b64encode
    expected = urlsafe_b64encode(raw).rstrip(b"=").decode()
    assert challenge == expected
    # RFC 7636 §4.1 — verifier length between 43 and 128 chars.
    assert 43 <= len(verifier) <= 128
    assert "=" not in challenge  # no padding


async def test_issue_and_consume_round_trip():
    state = await state_store.issue_state(
        user_id="user-1",
        provider="google",
        return_to="/employer/settings/integrations",
        code_verifier="v-" + "a" * 60,
    )
    payload = await state_store.consume_state(state, expected_provider="google")
    assert payload.user_id == "user-1"
    assert payload.provider == "google"
    assert payload.code_verifier.startswith("v-")


async def test_state_cannot_be_replayed():
    state = await state_store.issue_state(
        user_id="u",
        provider="google",
        return_to="/",
        code_verifier="v-" + "a" * 60,
    )
    await state_store.consume_state(state, expected_provider="google")
    with pytest.raises(InvalidStateError, match="expired or already used"):
        await state_store.consume_state(state, expected_provider="google")


async def test_state_rejects_tampered_signature():
    state = await state_store.issue_state(
        user_id="u",
        provider="google",
        return_to="/",
        code_verifier="v-" + "a" * 60,
    )
    nonce, user_id, provider, sig = state.split(".")
    tampered = f"{nonce}.{user_id}.{provider}.{sig[:-1]}A"
    with pytest.raises(InvalidStateError, match="signature"):
        await state_store.consume_state(tampered, expected_provider="google")


async def test_state_rejects_wrong_provider():
    state = await state_store.issue_state(
        user_id="u",
        provider="google",
        return_to="/",
        code_verifier="v-" + "a" * 60,
    )
    with pytest.raises(InvalidStateError, match="provider mismatch"):
        await state_store.consume_state(state, expected_provider="microsoft")


async def test_state_rejects_malformed_shape():
    with pytest.raises(InvalidStateError, match="shape"):
        await state_store.consume_state("not.enough.parts", expected_provider="google")
