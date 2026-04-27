"""Regression tests for SQL LIKE/ILIKE escaping helper.

A bypass here would re-open the SQL LIKE injection class of bugs that the
recent security audit closed across 30+ ilike call sites.
"""

from app.utils.sql import escape_like


def test_passthrough_safe_input():
    assert escape_like("python") == "python"
    assert escape_like("data science") == "data science"


def test_escapes_percent():
    assert escape_like("100%") == r"100\%"


def test_escapes_underscore():
    assert escape_like("foo_bar") == r"foo\_bar"


def test_escapes_backslash_first():
    # Backslash must be escaped before % and _, otherwise the inserted
    # backslash from %/_-escaping would itself get doubled.
    assert escape_like("a\\b") == "a\\\\b"


def test_combined_special_chars():
    assert escape_like(r"a%b_c\d") == r"a\%b\_c\\d"


def test_empty_string():
    assert escape_like("") == ""
