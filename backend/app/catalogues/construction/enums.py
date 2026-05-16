"""Small closed enums used across construction onboarding/matching."""

from __future__ import annotations


POSITION_TYPES: tuple[tuple[str, str], ...] = (
    ("training_practice", "Учебная практика"),
    ("production_practice", "Производственная практика"),
    ("prediploma_practice", "Преддипломная практика"),
    ("internship", "Стажировка"),
    ("internship_paid", "Стажировка с оплатой"),
    ("project_task", "Проектная задача (короткая)"),
    ("full_vacancy", "Полная вакансия"),
)


WORK_FORMATS: tuple[tuple[str, str], ...] = (
    ("office", "Офис"),
    ("remote", "Удалённо"),
    ("hybrid", "Гибрид"),
    ("site", "Стройплощадка"),
    ("combo", "Комбинированный"),
)


OBJECT_TYPES: tuple[tuple[str, str], ...] = (
    ("izhs", "ИЖС (частные дома)"),
    ("low_residential", "Малоэтажные жилые"),
    ("multi_residential", "Многоэтажные жилые"),
    ("public", "Общественные"),
    ("commercial", "Коммерческие"),
    ("industrial", "Промышленные"),
    ("linear", "Линейные объекты (дороги, сети)"),
    ("landscape", "Благоустройство и ландшафт"),
    ("reconstruction", "Реконструкция"),
    ("any", "Не имеет значения"),
)


DIRECTION_PROGRAMS: tuple[tuple[str, str], ...] = (
    ("construction", "Строительство"),
    ("architecture", "Архитектура"),
    ("urban_planning", "Градостроительство"),
    ("ges", "ГЭС"),
    ("geodesy_cadastre", "Геодезия и кадастр"),
    ("info_systems_construction", "Информационные системы в строительстве"),
    ("other", "Другое"),
)


AI_TOOLS: tuple[tuple[str, str], ...] = (
    ("midjourney", "Midjourney"),
    ("dalle", "DALL·E"),
    ("stable_diffusion", "Stable Diffusion"),
    ("chatgpt", "ChatGPT"),
    ("gemini", "Gemini"),
    ("claude", "Claude"),
    ("shedevrum", "Shedevrum"),
    ("veras", "Veras"),
    ("revit_ai_plugin", "Нейросети в Revit (плагины)"),
    ("none", "Не использую"),
)


PRACTICE_GOALS: tuple[tuple[str, str], ...] = (
    ("real_experience", "Получить опыт реальных задач"),
    ("find_job", "Найти место с дальнейшим трудоустройством"),
    ("choose_direction", "Определиться с направлением"),
    ("close_practice", "Закрыть требования вуза"),
)


CONTINUE_AFTER: tuple[tuple[str, str], ...] = (
    ("yes_full_employment", "Да, ищу место с трудоустройством"),
    ("yes_with_studies", "Да, при совмещении с учёбой"),
    ("no_just_practice", "Только практика"),
)


SOFT_SKILLS: tuple[tuple[str, str], ...] = (
    ("attention_to_detail", "Внимание к деталям"),
    ("drawing_accuracy", "Аккуратность в чертежах"),
    ("teamwork", "Работа в команде"),
    ("self_management", "Самостоятельность"),
    ("creativity", "Креативность"),
    ("analytical", "Аналитическое мышление"),
    ("spatial", "Пространственное мышление"),
    ("stress_resistance", "Стрессоустойчивость"),
    ("adaptive", "Адаптивность"),
    ("leadership", "Лидерство"),
    ("time_management", "Тайм-менеджмент"),
    ("public_speaking", "Публичные выступления"),
    ("client_communication", "Коммуникация с заказчиком"),
)


def options(items: tuple[tuple[str, str], ...]) -> list[dict]:
    return [{"slug": slug, "label": label} for slug, label in items]


def is_valid_slug(items: tuple[tuple[str, str], ...], slug: str) -> bool:
    return any(s == slug for s, _ in items)
