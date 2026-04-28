"""Project documentation sections (разделы проектной документации)."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class DocSection:
    slug: str
    label: str
    full_name: str


DOCUMENTATION_SECTIONS: tuple[DocSection, ...] = (
    DocSection("ar", "АР", "Архитектурные решения"),
    DocSection("kr", "КР", "Конструктивные решения"),
    DocSection("kj", "КЖ", "Конструкции железобетонные"),
    DocSection("km", "КМ", "Конструкции металлические"),
    DocSection("gp", "ГП", "Генеральный план"),
    DocSection("pzu", "ПЗУ", "Планировка земельного участка"),
    DocSection("ios1", "ИОС1", "Электроснабжение"),
    DocSection("ios2", "ИОС2", "Водоснабжение"),
    DocSection("ios3", "ИОС3", "Водоотведение"),
    DocSection("ios4", "ИОС4", "Отопление, вентиляция, кондиционирование (ОВиК)"),
    DocSection("ios5", "ИОС5", "Сети связи"),
    DocSection("ios6", "ИОС6", "Пожарная безопасность"),
    DocSection("auto_roads", "Автодороги", "Автомобильные дороги"),
    DocSection("pos", "ПОС", "Проект организации строительства"),
    DocSection("smetа", "Сметы", "Сметная документация"),
    DocSection("other", "Другое", "Прочие разделы"),
)


SLUG_TO_SECTION: dict[str, DocSection] = {s.slug: s for s in DOCUMENTATION_SECTIONS}


def is_valid_slug(slug: str) -> bool:
    return slug in SLUG_TO_SECTION


def as_options() -> list[dict]:
    return [
        {"slug": s.slug, "label": s.label, "full_name": s.full_name}
        for s in DOCUMENTATION_SECTIONS
    ]
