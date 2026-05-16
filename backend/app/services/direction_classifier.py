"""Vacancy direction classifier for the construction industry.

Heuristic keyword/skill scoring over the construction taxonomy
(see ``direction_classifier_construction``). The HH parser tags every search
query with a canonical direction hint (see ``parser.SEARCH_QUERIES``); when that
hint is present it is trusted directly, otherwise the heuristic picks the
best-matching construction direction.
"""

from __future__ import annotations

import logging

from app.services import direction_classifier_core as _core
from app.services import direction_classifier_construction as _construction

logger = logging.getLogger(__name__)

# Generic fallback when the heuristic finds no signal at all.
_DEFAULT_DIRECTION = "Инженер-проектировщик"


def heuristic_classify_construction(
    title: str,
    description: str,
    key_skills: list[str],
    hint: str | None = None,
) -> tuple[str, float, bool]:
    """Heuristic classification into a construction direction.

    Returns ``(direction, score, is_confident)``.
    """
    return _core.heuristic_classify(
        _construction.get_rules(),
        _construction.get_check_order(),
        _DEFAULT_DIRECTION,
        title, description, key_skills, hint,
        _construction.VALID_DIRECTIONS_CONSTRUCTION,
    )


def _is_construction_hint(hint: str | None) -> bool:
    return bool(hint) and hint in _construction.VALID_DIRECTIONS_CONSTRUCTION


def classify_direction(
    title: str,
    description: str,
    key_skills: list[str],
    hint: str | None = None,
) -> str:
    """Classify a vacancy into a construction-industry direction.

    The parser assigns a canonical direction hint per search query; when the
    hint is canonical we trust it. Otherwise the construction heuristic picks
    the best-matching direction.
    """
    if _is_construction_hint(hint):
        return hint  # type: ignore[return-value]
    direction, _score, _confident = heuristic_classify_construction(
        title, description, key_skills, hint,
    )
    return direction


async def classify_direction_ai(
    title: str,
    description: str,
    key_skills: list[str],
    hint: str | None = None,
) -> str:
    """Async wrapper for callers that ingest vacancies outside the parser."""
    return classify_direction(title, description, key_skills, hint)
