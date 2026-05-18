"""Construction-domain context builders shared by AI assistant prompts."""

from __future__ import annotations

from app.catalogues.construction import enums, roles, specialized_skills, tools
from app.catalogues.construction.programs import EDUCATION_LEVELS
from app.models.construction_student_profile import ConstructionStudentProfile
from app.models.user import User

_TOOL_FAMILY_LABELS: dict[str, str] = {
    "cad_bim": "CAD/BIM",
    "coordination": "Координация моделей",
    "analysis": "Расчёт конструкций",
    "estimating": "Сметы",
    "rendering": "Визуализация",
    "graphics": "Графика и презентации",
    "gis": "ГИС и геодезия",
    "office": "Офисные инструменты",
}


def _build_catalogue_context() -> str:
    """Assemble a static taxonomy of construction roles and software."""
    role_names = ", ".join(r.label_ru for r in roles.ROLES)
    families: dict[str, list[str]] = {}
    for tool in tools.TOOLS:
        families.setdefault(tool.family, []).append(tool.label)
    tool_lines = "\n".join(
        f"- {_TOOL_FAMILY_LABELS.get(fam, fam)}: {', '.join(items)}"
        for fam, items in families.items()
    )
    return (
        "СПРАВОЧНИК СТРОИТЕЛЬНОЙ ОТРАСЛИ\n"
        f"Профильные роли: {role_names}.\n"
        f"Профессиональное ПО по группам:\n{tool_lines}"
    )


CATALOGUE_CONTEXT: str = _build_catalogue_context()

_LEVEL_MAP: dict[str, str] = dict(EDUCATION_LEVELS)
_DIRECTION_PROGRAM_MAP: dict[str, str] = dict(enums.DIRECTION_PROGRAMS)
_PRACTICE_GOAL_MAP: dict[str, str] = dict(enums.PRACTICE_GOALS)
_WORK_FORMAT_MAP: dict[str, str] = dict(enums.WORK_FORMATS)
_OBJECT_TYPE_MAP: dict[str, str] = dict(enums.OBJECT_TYPES)
_SOFT_SKILL_MAP: dict[str, str] = dict(enums.SOFT_SKILLS)


def format_education(user: User) -> str:
    """Format the user's education block (university, level, course, program)."""
    onb = user.onboarding or {}
    parts: list[str] = []
    if user.university:
        parts.append(f"Вуз: {user.university}")
    level = onb.get("education_level")
    if level:
        parts.append(f"Уровень: {_LEVEL_MAP.get(level, level)}")
    if user.course:
        parts.append(f"Курс: {user.course}")
    program = onb.get("direction_program")
    if program:
        parts.append(f"Направление: {_DIRECTION_PROGRAM_MAP.get(program, program)}")
    if onb.get("gpa") is not None:
        parts.append(f"Средний балл: {onb['gpa']}")
    if not parts:
        return ""
    return "\n\nОбразование пользователя:\n" + "\n".join(parts)


def _labels(slugs: list | None, mapping: dict[str, str]) -> str:
    return ", ".join(mapping.get(s, s) for s in (slugs or []))


def _role_labels(slugs: list | None) -> str:
    found = [
        roles.SLUG_TO_ROLE[s].label_ru
        for s in (slugs or [])
        if s in roles.SLUG_TO_ROLE
    ]
    return ", ".join(found)


def _skill_labels(slugs: list | None) -> str:
    found = [
        specialized_skills.SLUG_TO_SKILL[s].label
        for s in (slugs or [])
        if s in specialized_skills.SLUG_TO_SKILL
    ]
    return ", ".join(found)


def _tool_levels(tool_levels: dict | None) -> str:
    parts: list[str] = []
    for slug, level in (tool_levels or {}).items():
        tool = tools.SLUG_TO_TOOL.get(slug)
        if tool and isinstance(level, int) and 1 <= level <= 5:
            parts.append(f"{tool.label} — {tools.LEVEL_LABELS[level]}")
    return ", ".join(parts)


def format_student_profile(profile: ConstructionStudentProfile | None) -> str:
    """Format a construction student's onboarding profile for the prompt."""
    if profile is None:
        return ""
    rows: list[tuple[str, str]] = [
        ("Целевые роли", _role_labels(profile.target_roles)),
        ("Владение ПО", _tool_levels(profile.tool_levels)),
        ("Профильные навыки", _skill_labels(profile.specialized_skills)),
        ("Типы объектов", _labels(profile.object_types, _OBJECT_TYPE_MAP)),
        ("Гибкие навыки", _labels(profile.soft_skills, _SOFT_SKILL_MAP)),
        ("Формат работы", _labels(profile.work_format, _WORK_FORMAT_MAP)),
    ]
    parts = [f"{label}: {value}" for label, value in rows if value]
    if profile.practice_goal:
        goal = _PRACTICE_GOAL_MAP.get(profile.practice_goal, profile.practice_goal)
        parts.append(f"Цель практики: {goal}")
    if profile.pay_expectation:
        parts.append(f"Ожидания по оплате: {profile.pay_expectation}")
    if profile.about_me:
        parts.append(f"О себе: {profile.about_me[:500]}")
    if not parts:
        return ""
    return "\n\nПрофиль студента (онбординг):\n" + "\n".join(parts)
