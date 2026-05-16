"""Education programs catalogue: bachelor / specialist / master directions.

Closed list, source: DSTU construction faculty.
Slug encodes the education level (`bach_`, `spec_`, `mag_`) so a flat list is
sufficient and the level can be inferred when needed.
"""

from __future__ import annotations

from dataclasses import dataclass


EDUCATION_LEVELS: tuple[tuple[str, str], ...] = (
    ("bachelor", "Бакалавриат"),
    ("specialist", "Специалитет"),
    ("master", "Магистратура"),
)


@dataclass(frozen=True)
class Program:
    slug: str
    label: str
    level: str  # bachelor | specialist | master
    code: str   # e.g. "08.03.01"


PROGRAMS: tuple[Program, ...] = (
    # ─── Бакалавриат ─────────────────────────────────────────────
    Program("bach_inf_modeling_urban", "08.03.01 Строительство — Информационное моделирование в городском строительстве", "bachelor", "08.03.01"),
    Program("bach_road_bridges_tunnels", "08.03.01 Строительство — Автодорожные мосты и тоннели", "bachelor", "08.03.01"),
    Program("bach_auto_roads", "08.03.01 Строительство — Автомобильные дороги", "bachelor", "08.03.01"),
    Program("bach_water_supply_mgmt", "08.03.01 Строительство — Инженерия и управление в системах водоснабжения (водоотведения)", "bachelor", "08.03.01"),
    Program("bach_heat_gas_vent", "08.03.01 Строительство — Теплогазоснабжение и вентиляция", "bachelor", "08.03.01"),
    Program("bach_materials_prod", "08.03.01 Строительство — Производство строительных материалов, изделий и конструкций", "bachelor", "08.03.01"),
    Program("bach_customs_expertise", "08.03.01 Строительство — Таможенная и судебная экспертиза строительных материалов и изделий", "bachelor", "08.03.01"),
    Program("bach_digital_civil", "08.03.01 Строительство — Цифровое гражданское строительство", "bachelor", "08.03.01"),
    Program("bach_pgs", "08.03.01 Строительство — Промышленное и гражданское строительство", "bachelor", "08.03.01"),
    Program("bach_real_estate_mgmt", "08.03.01 Строительство — Экспертиза и управление недвижимостью", "bachelor", "08.03.01"),
    Program("bach_structures", "08.03.01 Строительство — Строительные конструкции зданий и сооружений", "bachelor", "08.03.01"),
    Program("bach_building_design", "08.03.01 Строительство — Проектирование зданий", "bachelor", "08.03.01"),
    Program("bach_supervision_quality", "08.03.01 Строительство — Технический надзор и контроль качества в строительстве", "bachelor", "08.03.01"),
    Program("bach_urban_planning", "07.03.04 Градостроительство — Градостроительство", "bachelor", "07.03.04"),
    Program("bach_arch_design", "07.03.01 Архитектура — Архитектурное проектирование", "bachelor", "07.03.01"),
    Program("bach_landscape_design", "07.03.01 Архитектура — Ландшафтное проектирование", "bachelor", "07.03.01"),
    Program("bach_restoration", "07.03.02 Реконструкция и реставрация архитектурного наследия — Реставрация и приспособление объектов архитектурного наследия", "bachelor", "07.03.02"),

    # ─── Специалитет ─────────────────────────────────────────────
    Program("spec_unique_buildings", "08.05.01 Строительство уникальных зданий и сооружений — Строительство высотных и большепролётных зданий и сооружений", "specialist", "08.05.01"),
    Program("spec_road_recovery", "08.05.02 Строительство, эксплуатация, восстановление и техническое прикрытие автомобильных дорог, мостов и тоннелей", "specialist", "08.05.02"),
    Program("spec_applied_geodesy", "21.05.01 Прикладная геодезия", "specialist", "21.05.01"),

    # ─── Магистратура ────────────────────────────────────────────
    Program("mag_arch_creative", "07.04.01 Архитектура — Архитектура зданий и сооружений. Творческие концепции", "master", "07.04.01"),
    Program("mag_arch_computational", "07.04.01 Архитектура — Вычислительное архитектурное проектирование", "master", "07.04.01"),
    Program("mag_arch_sustainable", "07.04.01 Архитектура — Экоустойчивое архитектурное проектирование", "master", "07.04.01"),
    Program("mag_arch_heritage", "07.04.02 Реконструкция и реставрация архитектурного наследия — Теория и история архитектуры, реставрация архитектурного наследия", "master", "07.04.02"),
    Program("mag_arch_env_design", "07.04.03 Дизайн архитектурной среды — Концептуальное архитектурное проектирование средовых пространств", "master", "07.04.03"),
    Program("mag_urban_planning", "07.04.04 Градостроительство — Градостроительство", "master", "07.04.04"),
    Program("mag_tech_op_reconstruction", "08.04.01 Строительство — Техническая эксплуатация и реконструкция зданий и сооружений", "master", "08.04.01"),
    Program("mag_civil_construction", "08.04.01 Строительство — Гражданское строительство", "master", "08.04.01"),
    Program("mag_civil_engineering_en", "08.04.01 Строительство — Civil engineering", "master", "08.04.01"),
    Program("mag_water_supply", "08.04.01 Строительство — Водоснабжение и водоотведение", "master", "08.04.01"),
    Program("mag_customs_expertise", "08.04.01 Строительство — Таможенная и судебная экспертиза строительных материалов и изделий", "master", "08.04.01"),
    Program("mag_heat_gas_vent", "08.04.01 Строительство — Теплогазоснабжение и вентиляция", "master", "08.04.01"),
    Program("mag_territorial_planning", "08.04.01 Строительство — Территориальное планирование и управление развитием территорий", "master", "08.04.01"),
    Program("mag_forensic_expertise", "08.04.01 Строительство — Судебная строительно-техническая и стоимостная экспертиза объектов недвижимости", "master", "08.04.01"),
    Program("mag_inf_modeling_ai", "08.04.01 Строительство — Информационное моделирование и искусственный интеллект в строительстве и городском хозяйстве", "master", "08.04.01"),
    Program("mag_digital_design", "08.04.01 Строительство — Цифровизация в проектировании зданий", "master", "08.04.01"),
    Program("mag_auto_roads", "08.04.01 Строительство — Автомобильные дороги", "master", "08.04.01"),
    Program("mag_pgs", "08.04.01 Строительство — Промышленное и гражданское строительство", "master", "08.04.01"),
    Program("mag_supervision", "08.04.01 Строительство — Технический надзор и экспертиза в строительстве", "master", "08.04.01"),
    Program("mag_materials_prod", "08.04.01 Строительство — Производство строительных материалов, изделий и конструкций", "master", "08.04.01"),
    Program("mag_invest_construction", "08.04.01 Строительство — Управление инвестиционно-строительной деятельностью", "master", "08.04.01"),
    Program("mag_highways", "08.04.01 Строительство — Проектирование, строительство автомагистралей и управление их состоянием", "master", "08.04.01"),
    Program("mag_innovative_materials", "08.04.01 Строительство — Инновационные материалы в современном строительстве", "master", "08.04.01"),
    Program("mag_ai_construction", "08.04.01 Строительство — Искусственный интеллект в строительстве", "master", "08.04.01"),
    Program("mag_electrical_systems", "08.04.01 Строительство — Электротехнические системы зданий и сооружений", "master", "08.04.01"),
    Program("mag_project_mgmt_digital", "08.04.01 Строительство — Проектное управление в цифровом строительстве", "master", "08.04.01"),
    Program("mag_construction_tech", "08.04.01 Строительство — Технология и организация строительства", "master", "08.04.01"),
    Program("mag_tech_entrepreneurship", "08.04.01 Строительство — Технологическое предпринимательство в строительной индустрии", "master", "08.04.01"),
)


SLUG_TO_PROGRAM: dict[str, Program] = {p.slug: p for p in PROGRAMS}
LEVEL_SLUGS: frozenset[str] = frozenset(slug for slug, _ in EDUCATION_LEVELS)


def is_valid_slug(slug: str) -> bool:
    return slug in SLUG_TO_PROGRAM


def is_valid_level(level: str) -> bool:
    return level in LEVEL_SLUGS


def as_options() -> list[dict]:
    return [{"slug": p.slug, "label": p.label, "level": p.level, "code": p.code} for p in PROGRAMS]


def levels_as_options() -> list[dict]:
    return [{"slug": slug, "label": label} for slug, label in EDUCATION_LEVELS]
