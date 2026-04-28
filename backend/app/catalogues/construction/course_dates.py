"""Internship date windows by course, used for auto-fill in employer vacancy form.

Stored as (month, day) tuples — year is computed at form render time.
For курс 1-2 the window is intentionally None (flexible — student picks own dates).
"""

from __future__ import annotations

from datetime import date


# (start_month, start_day) → (end_month, end_day)
COURSE_DATE_WINDOWS: dict[int, tuple[tuple[int, int], tuple[int, int]] | None] = {
    1: None,
    2: None,
    3: ((6, 1), (6, 27)),   # 01.06–27.06
    4: ((4, 6), (5, 16)),   # 06.04–16.05
    5: None,
    6: None,  # магистратура — гибко
}


def window_for_course(course: int, year: int) -> tuple[date, date] | None:
    spec = COURSE_DATE_WINDOWS.get(course)
    if spec is None:
        return None
    (sm, sd), (em, ed) = spec
    return date(year, sm, sd), date(year, em, ed)
