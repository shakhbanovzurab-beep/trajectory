"""Refresh tokens are stored as sha256 hashes, never as raw values.

If this invariant ever breaks we are one DB leak away from full account
takeover across the fleet.
"""

import hashlib

from app.services.auth_service import _hash_refresh


def test_returns_hex_sha256():
    digest = _hash_refresh("abc")
    assert digest == hashlib.sha256(b"abc").hexdigest()
    assert len(digest) == 64
    assert all(c in "0123456789abcdef" for c in digest)


def test_deterministic_for_same_input():
    assert _hash_refresh("same") == _hash_refresh("same")


def test_avalanche_on_one_char_change():
    a = _hash_refresh("token-a")
    b = _hash_refresh("token-b")
    differing = sum(1 for x, y in zip(a, b) if x != y)
    # ~half the hex chars should differ under a good hash
    assert differing > 20
