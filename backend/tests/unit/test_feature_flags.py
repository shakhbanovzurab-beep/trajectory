"""Feature-flag evaluator — deterministic percent bucketing + overrides."""

from __future__ import annotations

from app.services.feature_flags import _percent_bucket


def test_percent_bucket_is_deterministic():
    a = _percent_bucket("integrations.google_calendar", "user-1")
    b = _percent_bucket("integrations.google_calendar", "user-1")
    assert a == b


def test_percent_bucket_spreads_across_range():
    values = [
        _percent_bucket("k", f"user-{i}") for i in range(300)
    ]
    assert min(values) < 10
    assert max(values) > 90
    # coarse uniformity — no single bucket dominates
    assert len(set(values)) > 50


def test_different_keys_produce_different_buckets():
    users = [f"u{i}" for i in range(50)]
    ka = {_percent_bucket("flag-a", u) for u in users}
    kb = {_percent_bucket("flag-b", u) for u in users}
    assert ka != kb
