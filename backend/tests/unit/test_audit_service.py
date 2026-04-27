"""Audit service — payload hashing + rate limiting."""

from __future__ import annotations

from app.services.audit_service import _hash_payload


def test_hash_payload_is_deterministic():
    a = _hash_payload({"b": 2, "a": 1})
    b = _hash_payload({"a": 1, "b": 2})
    assert a == b  # sorted keys → same hash irrespective of insertion order


def test_hash_payload_differs_on_value_change():
    assert _hash_payload({"a": 1}) != _hash_payload({"a": 2})


def test_hash_payload_none_is_none():
    assert _hash_payload(None) is None


def test_hash_payload_length_is_64_hex():
    digest = _hash_payload({"x": 1})
    assert len(digest) == 64
    assert all(c in "0123456789abcdef" for c in digest)
