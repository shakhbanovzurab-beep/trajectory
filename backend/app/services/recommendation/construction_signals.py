"""Construction-domain matching signals for the recommendation pipeline.

Each function computes one signal for a ``(student, vacancy)`` pair.
All functions are pure — no DB calls, no side-effects.  The composite
scorer in ``recommendation_service`` calls them and applies weights.

Signal weights (Phase 1 plan):
    25% tool_overlap (with must-semantics)
    15% documentation_section
    15% normative_overlap
    10% direction_match
    10% course_match
    10% object_type_overlap
     5% salary
     5% freshness
     5% behavioral
"""

from __future__ import annotations


# ── Tool overlap (25%) ──────────────────────────────────────────────


def tool_overlap_score(
    user_tool_levels: dict[str, int],
    required_tools: list[dict] | None,
) -> float:
    """Weighted overlap between student tool proficiencies and vacancy reqs.

    ``required_tools`` format: ``[{"tool_slug": "revit", "min_level": 3, "must": True}, ...]``

    Returns 0.0 if any ``must`` tool is below ``min_level`` (hard filter).
    Otherwise ``Σ min(user_level, required_level) / Σ required_level``.
    """
    if not required_tools or not user_tool_levels:
        return 0.5  # neutral when data missing

    total_req = 0.0
    total_matched = 0.0

    for req in required_tools:
        slug = req.get("tool_slug", "")
        min_level = req.get("min_level", 1)
        is_must = req.get("must", False)
        user_level = user_tool_levels.get(slug, 0)

        total_req += min_level

        if is_must and user_level < min_level:
            return 0.0  # hard filter — must tool not met

        total_matched += min(user_level, min_level)

    return total_matched / total_req if total_req > 0 else 0.5


# ── Normative overlap (15%) ─────────────────────────────────────────


def normative_overlap_score(
    user_normatives: list[str],
    required_normatives: list[str] | None,
) -> float:
    """Jaccard similarity between student normative docs and vacancy reqs."""
    if not required_normatives or not user_normatives:
        return 0.5

    u = set(user_normatives)
    r = set(required_normatives)
    intersection = u & r
    union = u | r
    return len(intersection) / len(union) if union else 0.5


# ── Documentation section match (15%) ───────────────────────────────


def documentation_section_match(
    student_sections: list[str],
    vacancy_sections: list[str] | None,
) -> float:
    """1.0 if any student target section matches any vacancy section, else 0.0."""
    if not vacancy_sections or not student_sections:
        return 0.5
    s = set(student_sections)
    v = set(vacancy_sections)
    return 1.0 if s & v else 0.0


# ── Course match (10%) ──────────────────────────────────────────────


def course_match(
    target_courses: list[int] | None,
    user_course: int | None,
) -> float:
    """1.0 if student's course is in the vacancy's target list, else 0.0."""
    if not target_courses or user_course is None:
        return 0.5
    return 1.0 if user_course in target_courses else 0.0


# ── Work format match (hard filter) ─────────────────────────────────


def work_format_match(
    student_formats: list[str],
    vacancy_formats: list[str] | None,
) -> float:
    """1.0 if formats overlap, 0.0 if incompatible (hard filter).

    If either side is empty, assume compatible (neutral = 0.5 → no penalty).
    """
    if not vacancy_formats or not student_formats:
        return 0.5
    s = set(student_formats)
    v = set(vacancy_formats)
    return 1.0 if s & v else 0.0


# ── Object type overlap (10%) ───────────────────────────────────────


def object_type_overlap(
    student_interests: list[str],
    vacancy_object_types: list[str] | None,
) -> float:
    """Jaccard similarity between student object-type interests and vacancy."""
    if not vacancy_object_types or not student_interests:
        return 0.5
    s = set(student_interests)
    v = set(vacancy_object_types)
    intersection = s & v
    union = s | v
    return len(intersection) / len(union) if union else 0.5


# ── Direction match (10%) ───────────────────────────────────────────


def direction_match(
    student_target_roles: list[str],
    vacancy_direction: str,
) -> float:
    """1.0 if vacancy direction is among student's target roles."""
    if not student_target_roles or not vacancy_direction:
        return 0.5
    # The catalogue stores slugs; direction_classifier_construction uses
    # Russian labels.  Try both slug → label mapping and direct match.
    from app.catalogues.construction.roles import SLUG_TO_ROLE

    # Resolve labels for student slugs
    student_labels = set()
    for slug in student_target_roles:
        role = SLUG_TO_ROLE.get(slug)
        if role:
            student_labels.add(role.label_ru)
        student_labels.add(slug)  # fallback — maybe already a label

    return 1.0 if vacancy_direction in student_labels else 0.0


# ── Composite construction score ────────────────────────────────────

# Weights from plan:
_W_TOOL = 0.25
_W_DOC = 0.15
_W_NORM = 0.15
_W_DIR = 0.10
_W_COURSE = 0.10
_W_OBJ = 0.10
_W_SALARY = 0.05
_W_FRESH = 0.05
_W_BEHAV = 0.05


def compute_construction_score(
    tool_sc: float,
    doc_sc: float,
    norm_sc: float,
    dir_sc: float,
    course_sc: float,
    obj_sc: float,
    salary_sc: float,
    freshness_sc: float,
    behavioral_sc: float,
    *,
    semantic_boost: float = 0.0,
) -> int:
    """Composite 0-100 score with construction weights.

    ``semantic_boost`` is added when the cosine similarity is high,
    acting as a tiebreaker — kept small to avoid overshadowing
    domain-specific signals.
    """
    raw = (
        tool_sc * _W_TOOL
        + doc_sc * _W_DOC
        + norm_sc * _W_NORM
        + dir_sc * _W_DIR
        + course_sc * _W_COURSE
        + obj_sc * _W_OBJ
        + salary_sc * _W_SALARY
        + freshness_sc * _W_FRESH
        + behavioral_sc * _W_BEHAV
        + semantic_boost * 0.05  # extra 5% from embedding
    )
    return min(int(raw * 100), 99)
