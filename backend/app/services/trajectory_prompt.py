"""System prompt and input mapping for «Моя траектория» generation.

Kept separate from the service so the (long) production spec does not bloat the
orchestration logic. The system prompt encodes the roadmap.sh-style skill-graph
contract; the user message carries the concrete student profile.
"""

from __future__ import annotations

import json
from typing import Any

from app.models.construction_student_profile import ConstructionStudentProfile
from app.models.user import User

SYSTEM_PROMPT = (
    "Ты — senior-архитектор образовательных систем в строительстве и гражданском "
    "инжиниринге. Сформируй персональную образовательную траекторию студента как "
    "ГРАФ навыков (аналог roadmap.sh), а не список дисциплин.\n\n"
    "ПРИНЦИПЫ:\n"
    "1. Узлы = навыки/компетенции; рёбра = зависимости (prerequisite).\n"
    "2. Этапы: База → Профиль → Инструменты → Практика → Специализация → Портфолио.\n"
    "3. Траектория ориентирована на конкретную профессиональную роль в строительстве.\n"
    "4. Каждый узел — реальный, применимый навык отрасли с конкретным результатом.\n\n"
    "МОДЕЛЬ УЗЛА: id, title, category, level (1-5), xp_required, prerequisites[], "
    "related_skills[], outcome, importance, resources[].\n"
    "Для КАЖДОГО узла обязательно заполни:\n"
    "- importance: 2-4 предложения — почему этот навык важен и зачем он нужен "
    "именно для целевой роли (с примером реальной рабочей ситуации);\n"
    "- resources: 3-5 конкретных материалов для изучения (книги, СП/ГОСТ, курсы, "
    "офиц. документация, видео) — каждый пунктом строкой.\n"
    "XP-ОРИЕНТИРЫ: тема +5, тест +20, практика +50, проект +200, реальный кейс +500.\n"
    "ПОРТФОЛИО: минимум 3 проекта (учебный, прикладной, итоговый capstone).\n\n"
    "ФОРМАТ ВЫВОДА — СТРОГО валидный JSON, без текста вне JSON, ровно такой:\n"
    '{"trajectory_name":"","target_role":"","summary":"",'
    '"nodes":[{"id":"","title":"","category":"","level":1,"xp_required":0,'
    '"prerequisites":[],"related_skills":[],"outcome":"","importance":"",'
    '"resources":[]}],'
    '"edges":[{"from":"","to":"","type":"prerequisite"}],'
    '"stages":[{"name":"","description":"","node_ids":[]}],'
    '"projects":[{"name":"","description":"","skills_applied":[],'
    '"tools_used":[],"result":""}],'
    '"career_outcome":{"job_titles":[],"industry_paths":[],'
    '"final_capabilities":""}}\n\n'
    "ОГРАНИЧЕНИЯ: только реальные навыки строительной отрасли; никаких общих "
    "учебных фраз; edges должны ссылаться на существующие node id; "
    "node_ids в stages — на существующие узлы."
)


def _derive_level(tool_levels: dict[str, Any]) -> str:
    values = {str(v).lower() for v in tool_levels.values()}
    if values & {"advanced", "expert", "продвинутый"}:
        return "продвинутый"
    if values & {"intermediate", "средний"}:
        return "средний"
    return "начальный"


def _field(
    profile: ConstructionStudentProfile | None, attr: str, default: Any,
) -> Any:
    if profile is None:
        return default
    return getattr(profile, attr, default) or default


def build_inputs(
    user: User,
    profile: ConstructionStudentProfile | None,
    target_role: str | None,
) -> dict[str, Any]:
    """Map User + construction profile fields onto the spec's placeholders."""
    roles = list(_field(profile, "target_roles", []))
    tools = dict(_field(profile, "tool_levels", {}))
    skills = list(_field(profile, "specialized_skills", []))
    objects = list(_field(profile, "object_types", []))
    docs = list(_field(profile, "documentation_sections", []))
    weekly = _field(profile, "weekly_load", "") or "не указано"
    resolved_role = (target_role or (roles[0] if roles else "") or "").strip()
    return {
        "PROGRAM": user.university or "не указана",
        "SPECIALIZATION": resolved_role or "общестроительная",
        "YEAR": user.course or "не указан",
        "TARGET_ROLE": resolved_role,
        "LEVEL": _derive_level(tools),
        "SKILLS": sorted(set(skills) | set(tools.keys())),
        "INTERESTS": objects + docs,
        "TIME_AVAILABILITY": weekly,
    }


def render_user_message(
    inputs: dict[str, Any],
    change_type: str,
    prev_payload: dict[str, Any] | None,
) -> str:
    parts = [
        "Данные студента:",
        json.dumps(inputs, ensure_ascii=False),
        f"\nТип обновления: {change_type}.",
    ]
    if change_type == "PATCH_UPDATE" and prev_payload:
        prev_nodes = [n.get("id") for n in prev_payload.get("nodes", [])]
        parts.append(
            "Это частичное обновление. Сохрани уже изученные узлы, добавляй "
            "новые и уточняй зависимости. Существующие узлы:\n"
            + json.dumps(prev_nodes, ensure_ascii=False)
        )
    parts.append("Верни ТОЛЬКО JSON по заданной схеме.")
    return "\n".join(parts)
