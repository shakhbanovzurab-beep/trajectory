"""Domain-neutral heuristic scorer for direction classification.

The DS classifier and the construction classifier both supply rule sets in the
same shape; this module evaluates them. Keeping the algorithm here lets us add
new domains without touching the existing tuned DS rules.
"""

from __future__ import annotations


DirectionRules = dict[str, dict[str, list[str]]]


def score_direction(
    rules: DirectionRules,
    direction: str,
    title_lower: str,
    desc_lower: str,
    skills_lower: list[str],
) -> float:
    """Compute heuristic score for a single direction against a vacancy."""
    spec = rules[direction]
    score = 0.0
    for ex in spec.get("exclude_title", []):
        if ex in title_lower:
            score -= 5.0
    for phrase in spec.get("title_phrases", []):
        if phrase in title_lower:
            score += 4.0
    for kw in spec.get("desc_keywords", []):
        if kw in desc_lower:
            score += 1.0
    for sk in spec.get("skills", []):
        if sk in skills_lower:
            score += 2.5
        elif sk in desc_lower:
            score += 0.5
    return score


def heuristic_classify(
    rules: DirectionRules,
    check_order: list[str],
    fallback: str,
    title: str,
    description: str,
    key_skills: list[str],
    hint: str | None,
    valid: list[str],
) -> tuple[str, float, bool]:
    """Generic heuristic classifier — used by both DS and construction.

    Returns (direction, score, is_confident).
    """
    title_lower = title.lower()
    desc_lower = description.lower() if description else ""
    skills_lower = [s.lower() for s in key_skills]

    scores: dict[str, float] = {}
    for direction in check_order:
        scores[direction] = score_direction(
            rules, direction, title_lower, desc_lower, skills_lower,
        )

    ranked = sorted(scores.items(), key=lambda x: x[1], reverse=True)
    best_dir, best_score = ranked[0]
    second = ranked[1][1] if len(ranked) > 1 else 0.0

    if best_score <= 0:
        if hint and hint in valid:
            return hint, 0.0, False
        return fallback, 0.0, False

    margin = best_score - second
    is_confident = best_score >= 4.0 and margin >= 2.0
    return best_dir, best_score, is_confident
