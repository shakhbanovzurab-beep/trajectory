"""Turn raw student / vacancy dicts into dense, deterministic feature vectors.

The same functions are used to build the training tensors and to encode live
serving requests, guaranteeing train/serve parity. Free text is handled
separately as a pre-computed e5 vector (``text_vec``) supplied by the platform.
"""

from __future__ import annotations

import numpy as np

from recsys import catalogues as cat

# ── precomputed slug → index maps ───────────────────────────────────
_ROLE_IX = {s: i for i, s in enumerate(cat.ROLE_SLUGS)}
_TOOL_IX = {s: i for i, s in enumerate(cat.TOOL_SLUGS)}
_NORM_IX = {s: i for i, s in enumerate(cat.NORMATIVE_SLUGS)}
_DOC_IX = {s: i for i, s in enumerate(cat.DOC_SECTION_SLUGS)}
_OBJ_IX = {s: i for i, s in enumerate(cat.OBJECT_TYPE_SLUGS)}
_SOFT_IX = {s: i for i, s in enumerate(cat.SOFT_SKILL_SLUGS)}
_AI_IX = {s: i for i, s in enumerate(cat.AI_TOOL_SLUGS)}
_FMT_IX = {s: i for i, s in enumerate(cat.WORK_FORMAT_SLUGS)}

_N_TOOLS = len(cat.TOOL_SLUGS)
_N_COURSES = 7  # courses 1..6 + graduate bucket
_PAY_NORM = 250_000.0

# Structured (non-text) feature dimensions — asserted by the unit-less builders.
STUDENT_FEAT_DIM = (
    len(_ROLE_IX) + _N_TOOLS + len(_NORM_IX) + len(_DOC_IX) + len(_OBJ_IX)
    + len(_SOFT_IX) + len(_AI_IX) + len(_FMT_IX) + 5
)
VACANCY_FEAT_DIM = (
    len(_ROLE_IX) + _N_TOOLS + len(_NORM_IX) + len(_DOC_IX) + len(_OBJ_IX)
    + len(_SOFT_IX) + len(_FMT_IX) + _N_COURSES + 3
)


# ── low-level helpers ───────────────────────────────────────────────
def _multihot(slugs, index: dict[str, int]) -> np.ndarray:
    vec = np.zeros(len(index), dtype=np.float32)
    for s in slugs or ():
        i = index.get(s)
        if i is not None:
            vec[i] = 1.0
    return vec


def _tool_levels_vec(tool_levels: dict | None) -> np.ndarray:
    vec = np.zeros(_N_TOOLS, dtype=np.float32)
    for slug, level in (tool_levels or {}).items():
        i = _TOOL_IX.get(slug)
        if i is not None:
            vec[i] = min(max(float(level), 0.0), 5.0) / 5.0
    return vec


def _required_tools_vec(required: list | None) -> np.ndarray:
    """Encode vacancy ``required_tools`` ([{tool_slug,min_level,must}]) as levels."""
    vec = np.zeros(_N_TOOLS, dtype=np.float32)
    for req in required or ():
        i = _TOOL_IX.get(req.get("tool_slug", ""))
        if i is None:
            continue
        level = float(req.get("min_level", 1))
        boost = 0.2 if req.get("must") else 0.0
        vec[i] = min(level / 5.0 + boost, 1.0)
    return vec


def _courses_multihot(courses) -> np.ndarray:
    vec = np.zeros(_N_COURSES, dtype=np.float32)
    for c in courses or ():
        idx = int(c) - 1
        if 0 <= idx < _N_COURSES:
            vec[idx] = 1.0
    return vec


def _salary_mid(record: dict) -> float:
    lo = float(record.get("salary_from") or 0)
    hi = float(record.get("salary_to") or 0)
    mid = (lo + hi) / 2 if (lo and hi) else (lo or hi)
    return min(mid / _PAY_NORM, 2.0)


# ── public encoders ─────────────────────────────────────────────────
def encode_student(record: dict) -> np.ndarray:
    """Return the structured student feature vector (no text)."""
    scalars = np.array([
        float(record.get("course") or 0) / 6.0,
        min(float(record.get("pay_min") or 0) / _PAY_NORM, 2.0),
        1.0 if record.get("travel_ready") else 0.0,
        1.0 if record.get("own_laptop") else 0.0,
        min(float(record.get("weekly_load") or 0) / 40.0, 1.0),
    ], dtype=np.float32)
    return np.concatenate([
        _multihot(record.get("target_roles"), _ROLE_IX),
        _tool_levels_vec(record.get("tool_levels")),
        _multihot(record.get("normatives"), _NORM_IX),
        _multihot(record.get("doc_sections"), _DOC_IX),
        _multihot(record.get("object_types"), _OBJ_IX),
        _multihot(record.get("soft_skills"), _SOFT_IX),
        _multihot(record.get("ai_tools"), _AI_IX),
        _multihot(record.get("work_format"), _FMT_IX),
        scalars,
    ])


def encode_vacancy(record: dict) -> np.ndarray:
    """Return the structured vacancy feature vector (no text)."""
    direction = record.get("direction")
    role_oh = _multihot([direction] if direction else [], _ROLE_IX)
    scalars = np.array([
        _salary_mid(record),
        min(float(record.get("duration_weeks") or 0) / 26.0, 2.0),
        min(float(record.get("hours_per_week") or 0) / 40.0, 1.0),
    ], dtype=np.float32)
    return np.concatenate([
        role_oh,
        _required_tools_vec(record.get("required_tools")),
        _multihot(record.get("required_normatives"), _NORM_IX),
        _multihot(record.get("documentation_section"), _DOC_IX),
        _multihot(record.get("object_types"), _OBJ_IX),
        _multihot(record.get("required_soft_skills"), _SOFT_IX),
        _multihot(record.get("work_format"), _FMT_IX),
        _courses_multihot(record.get("target_courses")),
        scalars,
    ])


def feature_coverage(record: dict, *, is_student: bool) -> float:
    """Fraction of the structured vector that is non-zero.

    Used by the cold-start gate: a near-empty onboarding yields low coverage.
    """
    vec = encode_student(record) if is_student else encode_vacancy(record)
    nonzero = float(np.count_nonzero(vec))
    return nonzero / float(vec.size)
