"""check_is_pro determines whether a user can reach /channels, /dm, /interview.

The gate is the only protection around Pro-only features, so each class
of user (free, pro-active, pro-expired, admin) gets an explicit check.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from types import SimpleNamespace

from app.services.auth_service import check_is_pro


def _user(**kwargs) -> SimpleNamespace:
    defaults = {"is_admin": False, "subscription_plan": "free", "pro_until": None}
    return SimpleNamespace(**{**defaults, **kwargs})


def test_free_user_is_not_pro():
    assert check_is_pro(_user()) is False


def test_pro_with_future_expiry_is_pro():
    future = datetime.now(timezone.utc) + timedelta(days=7)
    assert check_is_pro(_user(subscription_plan="pro", pro_until=future)) is True


def test_pro_with_past_expiry_is_not_pro():
    past = datetime.now(timezone.utc) - timedelta(days=1)
    assert check_is_pro(_user(subscription_plan="pro", pro_until=past)) is False


def test_admin_counts_as_pro_even_on_free_plan():
    assert check_is_pro(_user(is_admin=True, subscription_plan="free")) is True


def test_pro_without_expiry_is_pro_indefinitely():
    assert check_is_pro(_user(subscription_plan="pro", pro_until=None)) is True
