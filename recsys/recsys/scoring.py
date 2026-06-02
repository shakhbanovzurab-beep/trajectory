"""Content-based matching score for a (student, vacancy) pair.

Self-contained port of the backend ``construction_signals`` weights. Single
source of truth used in three places:
  * the synthetic generator — to drive a realistic interaction funnel,
  * the offline evaluator — as the heuristic baseline the neural models must beat,
  * the serving layer — as the cold-start / degradation fallback ranker.
"""

from __future__ import annotations

_W = {
    "tool": 0.25, "doc": 0.15, "norm": 0.15, "dir": 0.10,
    "course": 0.10, "obj": 0.10, "salary": 0.05, "fresh": 0.05,
}


def _jaccard(a, b) -> float:
    sa, sb = set(a or ()), set(b or ())
    if not sa or not sb:
        return 0.5
    union = sa | sb
    return len(sa & sb) / len(union) if union else 0.5


def tool_score(tool_levels: dict | None, required: list | None) -> float:
    """Weighted overlap; 0.0 if any ``must`` tool is below its min level."""
    if not required or not tool_levels:
        return 0.5
    total_req = 0.0
    matched = 0.0
    for req in required:
        slug = req.get("tool_slug", "")
        min_level = req.get("min_level", 1)
        user_level = tool_levels.get(slug, 0)
        total_req += min_level
        if req.get("must") and user_level < min_level:
            return 0.0
        matched += min(user_level, min_level)
    return matched / total_req if total_req else 0.5


def _any_overlap(a, b) -> float:
    sa, sb = set(a or ()), set(b or ())
    if not sa or not sb:
        return 0.5
    return 1.0 if sa & sb else 0.0


def _course_score(target_courses, course) -> float:
    if not target_courses or course is None:
        return 0.5
    return 1.0 if int(course) in {int(c) for c in target_courses} else 0.0


def _direction_score(target_roles, direction) -> float:
    if not target_roles or not direction:
        return 0.5
    return 1.0 if direction in set(target_roles) else 0.0


def _salary_score(pay_min, salary_from, salary_to) -> float:
    lo = float(salary_from or 0)
    hi = float(salary_to or 0)
    mid = (lo + hi) / 2 if (lo and hi) else (lo or hi)
    want = float(pay_min or 0)
    if not want or not mid:
        return 0.5
    ratio = mid / want
    if 0.8 <= ratio <= 1.5:
        return 1.0
    if 0.5 <= ratio <= 2.5:
        return 0.6
    return 0.2


def _freshness(published_days_ago) -> float:
    if published_days_ago is None:
        return 0.5
    return 1.0 / (1.0 + float(published_days_ago) / 30.0)


def affinity(student: dict, vacancy: dict) -> float:
    """Composite content affinity in [0, 1]."""
    parts = {
        "tool": tool_score(student.get("tool_levels"), vacancy.get("required_tools")),
        "doc": _any_overlap(student.get("doc_sections"), vacancy.get("documentation_section")),
        "norm": _jaccard(student.get("normatives"), vacancy.get("required_normatives")),
        "dir": _direction_score(student.get("target_roles"), vacancy.get("direction")),
        "course": _course_score(vacancy.get("target_courses"), student.get("course")),
        "obj": _jaccard(student.get("object_types"), vacancy.get("object_types")),
        "salary": _salary_score(student.get("pay_min"), vacancy.get("salary_from"), vacancy.get("salary_to")),
        "fresh": _freshness(vacancy.get("published_days_ago")),
    }
    # work format is a hard-ish filter: incompatible formats halve the score
    fmt = _any_overlap(student.get("work_format"), vacancy.get("work_format"))
    raw = sum(_W[k] * v for k, v in parts.items())
    return raw * (1.0 if fmt >= 0.5 else 0.5)
