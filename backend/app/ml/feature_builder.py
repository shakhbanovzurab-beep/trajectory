"""Build (user, vacancy) feature vectors for CatBoost training and inference.

All features are deterministic given the same inputs — no randomness.
The schema_version must be bumped whenever features are added or reordered.
"""

from __future__ import annotations

from typing import Any

from app.services.recommendation.construction_signals import (
    tool_overlap_score,
    normative_overlap_score,
    documentation_section_match,
)

SCHEMA_VERSION = 1

# Feature names in order — must match _build_row output
NUMERIC_FEATURES = [
    "cosine_sim",
    "tool_overlap",
    "normative_overlap",
    "doc_section_match",
    "salary_fit",
    "freshness",
    "behavioral",
    "employer_invite_count",
]

CAT_FEATURES = [
    "direction",
    "position_type",
    "work_format",
    "course",
]

ALL_FEATURES = NUMERIC_FEATURES + CAT_FEATURES


def build_row(
    cosine_dist: float,
    vacancy: dict[str, Any],
    user_profile: dict[str, Any],
    behavioral_score: float = 0.3,
    employer_invite_count: int = 0,
) -> dict[str, Any]:
    """Return a single feature row as a plain dict."""
    return {
        "cosine_sim": _cosine_sim(cosine_dist),
        "tool_overlap": _tool_overlap(vacancy, user_profile),
        "normative_overlap": _normative_overlap(vacancy, user_profile),
        "doc_section_match": _doc_section(vacancy, user_profile),
        "salary_fit": _salary_fit(vacancy, user_profile),
        "freshness": _freshness(vacancy),
        "behavioral": behavioral_score,
        "employer_invite_count": min(employer_invite_count, 100) / 100.0,
        "direction": vacancy.get("direction") or "unknown",
        "position_type": vacancy.get("position_type") or "unknown",
        "work_format": _first_format(vacancy),
        "course": str(user_profile.get("course") or "0"),
    }


def build_batch(rows: list[dict[str, Any]]):
    """Convert list of feature dicts to parallel lists for CatBoost."""
    numerics = [[r[f] for f in NUMERIC_FEATURES] for r in rows]
    cats = [[r[f] for f in CAT_FEATURES] for r in rows]
    return numerics, cats


# ── private helpers ────────────────────────────────────────────

def _cosine_sim(dist: float) -> float:
    return max(0.0, 1.0 - dist)


def _tool_overlap(vacancy: dict, profile: dict) -> float:
    req = vacancy.get("required_tools") or []
    levels = profile.get("tool_levels") or {}
    if not req or not levels:
        return 0.5
    return tool_overlap_score(levels, req)


def _normative_overlap(vacancy: dict, profile: dict) -> float:
    req = vacancy.get("required_normatives") or []
    user = profile.get("normative_docs") or []
    if not req or not user:
        return 0.5
    return normative_overlap_score(user, req)


def _doc_section(vacancy: dict, profile: dict) -> float:
    vac_section = vacancy.get("documentation_section") or []
    user_sections = profile.get("documentation_sections") or []
    return float(documentation_section_match(user_sections, vac_section))


def _salary_fit(vacancy: dict, profile: dict) -> float:
    sf = vacancy.get("salary_from") or 0
    st = vacancy.get("salary_to") or 0
    vac_mid = (sf + st) // 2 if (sf and st) else (sf or st)
    desired = profile.get("desired_salary")
    if not desired or not vac_mid:
        return 0.5
    ratio = vac_mid / desired
    if 0.8 <= ratio <= 1.5:
        return 1.0
    if 0.5 <= ratio <= 2.0:
        return 0.6
    return 0.2


def _freshness(vacancy: dict) -> float:
    published = vacancy.get("published_days_ago")
    if published is None:
        return 0.5
    return 1.0 / (1.0 + published / 30.0)


def _first_format(vacancy: dict) -> str:
    fmt = vacancy.get("work_format") or []
    if isinstance(fmt, list) and fmt:
        return fmt[0]
    return "unknown"
