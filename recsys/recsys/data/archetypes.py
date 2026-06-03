"""Sample coherent construction-domain profiles from role-family archetypes.

Keeping skills, normatives, documentation sections and object types consistent
with a student's (or vacancy's) role family is what makes the synthetic data
behave like the real funnel instead of uniform noise.
"""

from __future__ import annotations

import numpy as np

from recsys import catalogues as cat

_RUSSIAN_CITIES = (
    "Москва", "Санкт-Петербург", "Казань", "Новосибирск", "Екатеринбург",
    "Краснодар", "Нижний Новгород", "Ростов-на-Дону", "Самара", "Тюмень",
)
_FAMILIES = tuple(sorted({fam for fam in cat.ROLE_FAMILY.values()}))
_ROLES_BY_FAMILY: dict[str, list[str]] = {}
for _slug, _fam in cat.ROLE_FAMILY.items():
    _ROLES_BY_FAMILY.setdefault(_fam, []).append(_slug)


def pick_family(rng: np.random.Generator) -> str:
    return str(rng.choice(_FAMILIES))


def _sample(rng: np.random.Generator, pool, lo: int, hi: int) -> list:
    pool = list(pool)
    if not pool:
        return []
    k = int(rng.integers(lo, min(hi, len(pool)) + 1))
    if k <= 0:
        return []
    return [str(x) for x in rng.choice(pool, size=k, replace=False)]


def _family_tools(family: str) -> list[str]:
    tools: list[str] = []
    for tf in cat.FAMILY_TOOL_FAMILIES.get(family, ()):  # noqa: PERF401 (clarity)
        tools.extend(cat.TOOL_FAMILIES.get(tf, ()))
    return tools


def sample_tool_levels(rng: np.random.Generator, family: str, sparse: bool) -> dict[str, int]:
    """Assign 1-5 proficiency to a handful of family-relevant tools."""
    pool = _family_tools(family)
    if not pool:
        return {}
    hi = 3 if sparse else 7
    chosen = _sample(rng, pool, 1 if sparse else 2, hi)
    levels = {}
    for slug in chosen:
        # in-family tools skew higher (3-5); occasional weak cross-skill (1-2)
        levels[slug] = int(rng.integers(3, 6) if rng.random() > 0.25 else rng.integers(1, 3))
    return levels


def sample_student(rng: np.random.Generator, family: str, sparse: bool) -> dict:
    """Profile dict (without id/text) for a student of the given family."""
    roles = _sample(rng, _ROLES_BY_FAMILY.get(family, ()), 1, 2)
    return {
        "target_roles": roles,
        "tool_levels": sample_tool_levels(rng, family, sparse),
        "normatives": [] if sparse else _sample(rng, cat.NORMATIVE_SLUGS, 1, 3),
        "doc_sections": _sample(rng, cat.FAMILY_DOC_SECTIONS.get(family, ()), 1, 2),
        "object_types": _sample(rng, cat.FAMILY_OBJECT_TYPES.get(family, ()), 1, 2),
        "soft_skills": _sample(rng, cat.SOFT_SKILL_SLUGS, 1, 4),
        "ai_tools": [] if sparse else _sample(rng, cat.AI_TOOL_SLUGS, 0, 2),
        "work_format": _sample(rng, cat.WORK_FORMAT_SLUGS, 1, 2),
        "course": int(rng.integers(1, 7)),
        "pay_min": int(rng.choice([0, 0, 30_000, 50_000, 70_000, 100_000])),
        "travel_ready": bool(rng.random() > 0.5),
        "own_laptop": bool(rng.random() > 0.3),
        "weekly_load": int(rng.choice([10, 20, 30, 40])),
        "city": str(rng.choice(_RUSSIAN_CITIES)),
    }


def sample_vacancy(rng: np.random.Generator, family: str) -> dict:
    """Vacancy dict (without id/company/text) for the given family."""
    direction = str(rng.choice(_ROLES_BY_FAMILY.get(family, ["designer_engineer"])))
    required_tools = _required_tools(rng, family)
    salary_from = int(rng.choice([0, 30_000, 40_000, 60_000, 80_000]))
    return {
        "direction": direction,
        "required_tools": required_tools,
        "required_normatives": _sample(rng, cat.NORMATIVE_SLUGS, 0, 2),
        "documentation_section": _sample(rng, cat.FAMILY_DOC_SECTIONS.get(family, ()), 1, 2),
        "object_types": _sample(rng, cat.FAMILY_OBJECT_TYPES.get(family, ()), 1, 2),
        "required_soft_skills": _sample(rng, cat.SOFT_SKILL_SLUGS, 0, 3),
        "work_format": _sample(rng, cat.WORK_FORMAT_SLUGS, 1, 2),
        "target_courses": sorted(int(c) for c in _sample(rng, range(1, 7), 2, 4)),
        "salary_from": salary_from,
        "salary_to": salary_from + int(rng.choice([0, 20_000, 40_000])) if salary_from else 0,
        "duration_weeks": int(rng.choice([4, 8, 12, 26])),
        "hours_per_week": int(rng.choice([10, 20, 30, 40])),
        "city": str(rng.choice(_RUSSIAN_CITIES)),
        "published_days_ago": int(rng.integers(0, 90)),
    }


def _required_tools(rng: np.random.Generator, family: str) -> list[dict]:
    pool = _family_tools(family)
    chosen = _sample(rng, pool, 2, 4)
    out = []
    for i, slug in enumerate(chosen):
        out.append({
            "tool_slug": slug,
            "min_level": int(rng.integers(2, 5)),
            "must": i == 0 and rng.random() > 0.5,  # at most one hard must per vacancy
        })
    return out


def family_count() -> int:
    return len(_FAMILIES)


def family_index(family: str) -> int:
    return _FAMILIES.index(family)
