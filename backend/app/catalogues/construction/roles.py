"""Construction student-target roles. Closed catalogue from ТЗ §2 шаг 3.1."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Role:
    slug: str
    label_ru: str
    family: str  # bim | design | estimating | site | survey | viz | architecture | landscape | interior | supply | marketing


ROLES: tuple[Role, ...] = (
    Role("bim_modeller", "BIM-моделлер", "bim"),
    Role("bim_author", "BIM-автор", "bim"),
    Role("bim_coordinator", "BIM-координатор", "bim"),
    Role("bim_manager", "BIM-менеджер", "bim"),
    Role("assistant_gip", "Помощник ГИПа", "design"),
    Role("assistant_gap", "Помощник ГАПа", "design"),
    Role("assistant_pto", "Помощник инженера ПТО", "site"),
    Role("designer_engineer", "Инженер-проектировщик", "design"),
    Role("construction_control", "Инженер строительного контроля", "site"),
    Role("smetcheek", "Сметчик", "estimating"),
    Role("geodesist", "Геодезист", "survey"),
    Role("visualizer", "Визуализатор (3D-художник)", "viz"),
    Role("architect", "Архитектор", "architecture"),
    Role("landscape_designer", "Ландшафтный дизайнер", "landscape"),
    Role("interior_designer", "Дизайнер интерьера", "interior"),
    Role("assistant_supply", "Помощник снабжения", "supply"),
    Role("assistant_marketer", "Помощник маркетолога", "marketing"),
)


SLUG_TO_ROLE: dict[str, Role] = {r.slug: r for r in ROLES}


def is_valid_slug(slug: str) -> bool:
    return slug in SLUG_TO_ROLE


def as_options() -> list[dict]:
    return [{"slug": r.slug, "label": r.label_ru, "family": r.family} for r in ROLES]
