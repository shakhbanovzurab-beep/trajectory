"""Specialized construction skills. From ТЗ §2 шаг 5.1."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class SpecSkill:
    slug: str
    label: str
    section: str  # bim | calc | docs | site | survey | viz | env | ai


SPECIALIZED_SKILLS: tuple[SpecSkill, ...] = (
    SpecSkill("bim_arch", "BIM-моделирование архитектуры", "bim"),
    SpecSkill("bim_struct", "BIM-моделирование конструктива", "bim"),
    SpecSkill("bim_mep", "BIM-моделирование инженерных систем", "bim"),
    SpecSkill("revit_families", "Создание семейств Revit", "bim"),
    SpecSkill("parametric", "Параметризация (Dynamo, Grasshopper)", "bim"),
    SpecSkill("federated_models", "Работа со сводными моделями", "bim"),
    SpecSkill("clash_detection", "Координация коллизий", "bim"),
    SpecSkill("bep", "Подготовка BEP", "bim"),
    SpecSkill("calc_foundation", "Расчёт фундаментов", "calc"),
    SpecSkill("calc_steel", "Расчёт металлоконструкций", "calc"),
    SpecSkill("calc_concrete", "Расчёт ЖБ-конструкций", "calc"),
    SpecSkill("estimate_calc", "Сметные расчёты", "docs"),
    SpecSkill("vor", "Подсчёт объёмов работ (ВОР)", "docs"),
    SpecSkill("insolation", "Работа с инсоляцией и КЕО", "calc"),
    SpecSkill("energy_modeling", "Энергомоделирование", "calc"),
    SpecSkill("topo_survey", "Топосъёмка и геодезия", "survey"),
    SpecSkill("cadastre", "Кадастровые работы", "survey"),
    SpecSkill("drawings_read", "Чтение и анализ чертежей", "docs"),
    SpecSkill("drawings_spds", "Оформление чертежей по СПДС", "docs"),
    SpecSkill("pdf_complete", "Подготовка комплектов PDF", "docs"),
    SpecSkill("tender_docs", "Работа с тендерной документацией", "docs"),
    SpecSkill("site_control", "Стройконтроль на объекте", "site"),
    SpecSkill("author_supervision", "Авторский надзор", "site"),
    SpecSkill("gp_analysis", "Анализ генплана", "calc"),
    SpecSkill("renders_arch", "Архитектурная визуализация", "viz"),
    SpecSkill("renders_interior", "Интерьерная визуализация", "viz"),
    SpecSkill("ai_in_design", "Применение ИИ в проектировании", "ai"),
)


SLUG_TO_SKILL: dict[str, SpecSkill] = {s.slug: s for s in SPECIALIZED_SKILLS}


def is_valid_slug(slug: str) -> bool:
    return slug in SLUG_TO_SKILL


def as_options() -> list[dict]:
    return [{"slug": s.slug, "label": s.label, "section": s.section} for s in SPECIALIZED_SKILLS]
