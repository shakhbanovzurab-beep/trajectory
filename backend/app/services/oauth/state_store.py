"""CSRF state + PKCE verifier storage for the OAuth authorize→callback dance.

State tokens are signed with JWT_SECRET_KEY (HMAC-SHA256) and held in Redis
for 10 minutes with the PKCE verifier alongside them. We never trust the
state returned by the browser without both the HMAC match *and* the Redis
lookup — so an attacker who forges a state cookie still can't replay without
hijacking Redis.
"""

from __future__ import annotations

import base64
import hashlib
import hmac
import json
import os
import secrets
from dataclasses import dataclass

from app.services.cache_service import get_redis

_STATE_TTL_SECONDS = 600
_PKCE_VERIFIER_BYTES = 48
_STATE_NONCE_BYTES = 24


def _secret() -> bytes:
    raw = os.environ.get("JWT_SECRET_KEY", "")
    if not raw:
        raise RuntimeError("state_store requires JWT_SECRET_KEY")
    return raw.encode("utf-8")


@dataclass(frozen=True)
class StatePayload:
    """What we persist while the user is bouncing through the IdP."""

    user_id: str
    provider: str
    return_to: str
    code_verifier: str


def new_code_verifier() -> str:
    """RFC 7636 code_verifier: 43-128 chars of URL-safe base64."""
    return _b64url(secrets.token_bytes(_PKCE_VERIFIER_BYTES))


def code_challenge_for(verifier: str) -> str:
    """S256 PKCE challenge — SHA256 of the verifier, base64url, no padding."""
    digest = hashlib.sha256(verifier.encode("ascii")).digest()
    return _b64url(digest)


async def issue_state(
    *,
    user_id: str,
    provider: str,
    return_to: str,
    code_verifier: str,
) -> str:
    """Create a signed state + stash the verifier in Redis for 10 min."""
    nonce = _b64url(secrets.token_bytes(_STATE_NONCE_BYTES))
    body = f"{nonce}.{user_id}.{provider}"
    signature = _sign(body)
    state = f"{body}.{signature}"
    payload = StatePayload(
        user_id=user_id,
        provider=provider,
        return_to=return_to,
        code_verifier=code_verifier,
    )
    await _put(nonce, payload)
    return state


async def consume_state(state: str, *, expected_provider: str) -> StatePayload:
    """Validate HMAC + provider + Redis presence; atomically delete the record."""
    parts = state.split(".")
    if len(parts) != 4:
        raise InvalidStateError("state shape")
    nonce, user_id, provider, signature = parts
    expected_sig = _sign(f"{nonce}.{user_id}.{provider}")
    if not hmac.compare_digest(expected_sig, signature):
        raise InvalidStateError("bad signature")
    if provider != expected_provider:
        raise InvalidStateError("provider mismatch")
    payload = await _pop(nonce)
    if payload is None:
        raise InvalidStateError("state expired or already used")
    if payload.user_id != user_id or payload.provider != provider:
        raise InvalidStateError("payload mismatch")
    return payload


class InvalidStateError(Exception):
    """Raised by consume_state when state is malformed, forged, or expired."""


def _b64url(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode("ascii")


def _sign(body: str) -> str:
    digest = hmac.new(_secret(), body.encode("utf-8"), hashlib.sha256).digest()
    return _b64url(digest)


def _redis_key(nonce: str) -> str:
    return f"oauth:state:{nonce}"


async def _put(nonce: str, payload: StatePayload) -> None:
    redis = get_redis()
    if redis is None:
        raise RuntimeError("state_store requires Redis; unavailable")
    data = json.dumps(payload.__dict__)
    await redis.setex(_redis_key(nonce), _STATE_TTL_SECONDS, data)


async def _pop(nonce: str) -> StatePayload | None:
    redis = get_redis()
    if redis is None:
        raise RuntimeError("state_store requires Redis; unavailable")
    key = _redis_key(nonce)
    raw = await redis.get(key)
    if raw is None:
        return None
    await redis.delete(key)
    data = json.loads(raw)
    return StatePayload(**data)
