"""Thematic tracks: group the 48 education programs into curated profiles.

Each program maps to exactly one track. A track curates the catalogue subsets
(roles, tool families, skills, doc sections, object types, normative docs, AI
tools) relevant to that profile, so the onboarding wizard can show a focused,
professional set instead of the full catalogue.

Edge-case placements (deliberate): ``mag_tech_op_reconstruction`` sits in ``pgs``
(a building-construction discipline), ``bach_real_estate_mgmt`` in
``expertise_supervision`` (expertise focus), ``mag_tech_entrepreneurship`` in
``materials`` (construction-industry framing).

An import-time self-test guards against data drift — every program must be
mapped and every subset slug must exist in its source catalogue.
"""

from __future__ import annotations

from dataclasses import dataclass

from app.catalogues.construction import documentation_sections
from app.catalogues.construction import enums
from app.catalogues.construction import normative_docs
from app.catalogues.construction import programs
from app.catalogues.construction import roles
from app.catalogues.construction import specialized_skills
from app.catalogues.construction import tools


@dataclass(frozen=True)
class Track:
    slug: str
    name: str
    roles: tuple[str, ...]
    tool_families: tuple[str, ...]
    specialized_skills: tuple[str, ...]
    documentation_sections: tuple[str, ...]
    object_types: tuple[str, ...]
    normative_docs: tuple[str, ...]
    ai_tools: tuple[str, ...]


TRACKS: tuple[Track, ...] = (
    Track(
        "pgs", "Промышленное и гражданское строительство",
        roles=("designer_engineer", "assistant_gip", "assistant_pto",
               "construction_control", "bim_modeller"),
        tool_families=("cad_bim", "coordination", "analysis", "estimating", "office"),
        specialized_skills=("bim_struct", "calc_concrete", "calc_steel", "calc_foundation",
                            "drawings_read", "drawings_spds", "site_control", "federated_models"),
        documentation_sections=("ar", "kr", "kj", "km", "pos", "gp", "other"),
        object_types=("multi_residential", "public", "commercial", "industrial",
                      "reconstruction", "any"),
        normative_docs=("gost", "sp", "snip", "spds", "fz_384"),
        ai_tools=("chatgpt", "claude", "gemini", "revit_ai_plugin", "none"),
    ),
    Track(
        "architecture", "Архитектура",
        roles=("architect", "assistant_gap", "visualizer", "bim_author", "interior_designer"),
        tool_families=("cad_bim", "rendering", "graphics", "office"),
        specialized_skills=("bim_arch", "revit_families", "drawings_spds", "drawings_read",
                            "insolation", "gp_analysis", "renders_arch", "ai_in_design"),
        documentation_sections=("ar", "gp", "pzu", "other"),
        object_types=("izhs", "low_residential", "multi_residential", "public",
                      "commercial", "any"),
        normative_docs=("sp", "spds", "gost", "urban_code"),
        ai_tools=("midjourney", "stable_diffusion", "veras", "shedevrum",
                  "revit_ai_plugin", "chatgpt", "none"),
    ),
    Track(
        "urban_planning", "Градостроительство",
        roles=("urban_planner", "architect", "assistant_gap", "geodesist"),
        tool_families=("cad_bim", "gis", "graphics", "office"),
        specialized_skills=("gp_analysis", "insolation", "drawings_read", "topo_survey",
                            "bim_arch", "ai_in_design"),
        documentation_sections=("gp", "pzu", "ar", "other"),
        object_types=("multi_residential", "public", "landscape", "linear", "any"),
        normative_docs=("urban_code", "land_code", "zoning_rules", "sp"),
        ai_tools=("midjourney", "stable_diffusion", "chatgpt", "gemini", "none"),
    ),
    Track(
        "roads_bridges", "Дороги, мосты, тоннели",
        roles=("road_engineer", "assistant_gip", "geodesist",
               "assistant_pto", "construction_control"),
        tool_families=("cad_bim", "analysis", "gis", "estimating", "office"),
        specialized_skills=("calc_foundation", "calc_steel", "calc_concrete", "topo_survey",
                            "drawings_read", "drawings_spds", "site_control"),
        documentation_sections=("auto_roads", "gp", "kr", "pos", "other"),
        object_types=("linear", "reconstruction", "any"),
        normative_docs=("gost", "sp", "snip", "spds"),
        ai_tools=("chatgpt", "claude", "gemini", "none"),
    ),
    Track(
        "engineering_systems", "Инженерные системы (ВК/ТГВ/электрика)",
        roles=("mep_engineer", "assistant_gip", "bim_modeller", "assistant_pto"),
        tool_families=("cad_bim", "coordination", "analysis", "gis", "office"),
        specialized_skills=("bim_mep", "calc_steel", "energy_modeling", "drawings_spds",
                            "drawings_read", "clash_detection"),
        documentation_sections=("ios1", "ios2", "ios3", "ios4", "ios5", "ios6", "other"),
        object_types=("multi_residential", "public", "commercial", "industrial", "any"),
        normative_docs=("sp", "gost", "snip", "spds"),
        ai_tools=("chatgpt", "claude", "revit_ai_plugin", "none"),
    ),
    Track(
        "geodesy_cadastre", "Геодезия и кадастр",
        roles=("cadastral_engineer", "geodesist"),
        tool_families=("gis", "cad_bim", "office"),
        specialized_skills=("topo_survey", "cadastre", "gp_analysis", "drawings_read"),
        documentation_sections=("gp", "pzu", "auto_roads", "other"),
        object_types=("linear", "landscape", "industrial", "any"),
        normative_docs=("land_code", "zoning_rules", "urban_code", "gost", "sp"),
        ai_tools=("chatgpt", "gemini", "none"),
    ),
    Track(
        "digital_bim", "BIM и цифровое строительство",
        roles=("bim_modeller", "bim_author", "bim_coordinator", "bim_manager"),
        tool_families=("cad_bim", "coordination", "analysis", "office"),
        specialized_skills=("bim_arch", "bim_struct", "bim_mep", "revit_families", "parametric",
                            "federated_models", "clash_detection", "bep", "ai_in_design"),
        documentation_sections=("ar", "kr", "kj", "km", "ios1", "ios2", "ios3", "ios4", "other"),
        object_types=("multi_residential", "public", "commercial", "industrial", "any"),
        normative_docs=("gost", "sp", "spds", "fz_384"),
        ai_tools=("chatgpt", "claude", "gemini", "revit_ai_plugin", "stable_diffusion", "none"),
    ),
    Track(
        "expertise_supervision", "Экспертиза и надзор",
        roles=("expert_engineer", "construction_control", "assistant_pto", "smetcheek"),
        tool_families=("cad_bim", "estimating", "office"),
        specialized_skills=("drawings_read", "estimate_calc", "vor", "site_control",
                            "author_supervision", "tender_docs"),
        documentation_sections=("ar", "kr", "smetа", "pos", "other"),
        object_types=("multi_residential", "public", "commercial", "reconstruction", "any"),
        normative_docs=("gost", "sp", "fz_384", "urban_code", "snip"),
        ai_tools=("chatgpt", "claude", "gemini", "none"),
    ),
    Track(
        "materials", "Производство стройматериалов",
        roles=("lab_technologist", "assistant_supply", "assistant_marketer"),
        tool_families=("cad_bim", "analysis", "office"),
        specialized_skills=("calc_concrete", "calc_steel", "drawings_read", "ai_in_design"),
        documentation_sections=("kr", "kj", "km", "other"),
        object_types=("industrial", "multi_residential", "any"),
        normative_docs=("gost", "sp", "fz_384"),
        ai_tools=("chatgpt", "gemini", "none"),
    ),
    Track(
        "restoration", "Реставрация наследия",
        roles=("restoration_architect", "architect", "assistant_gap", "visualizer"),
        tool_families=("cad_bim", "rendering", "graphics", "office"),
        specialized_skills=("bim_arch", "drawings_read", "drawings_spds",
                            "author_supervision", "renders_arch"),
        documentation_sections=("ar", "kr", "gp", "other"),
        object_types=("public", "reconstruction", "low_residential", "any"),
        normative_docs=("sp", "gost", "spds", "urban_code"),
        ai_tools=("midjourney", "stable_diffusion", "veras", "chatgpt", "none"),
    ),
    Track(
        "landscape", "Ландшафт",
        roles=("landscape_designer", "architect", "visualizer"),
        tool_families=("cad_bim", "rendering", "gis", "graphics", "office"),
        specialized_skills=("gp_analysis", "renders_arch", "drawings_spds",
                            "drawings_read", "bim_arch"),
        documentation_sections=("gp", "pzu", "ar", "other"),
        object_types=("landscape", "public", "low_residential", "izhs", "any"),
        normative_docs=("sp", "spds", "land_code", "urban_code"),
        ai_tools=("midjourney", "stable_diffusion", "veras", "shedevrum", "none"),
    ),
    Track(
        "construction_management", "Управление и инвестиции в строительстве",
        roles=("project_administrator", "smetcheek", "assistant_supply", "assistant_marketer"),
        tool_families=("estimating", "office", "cad_bim"),
        specialized_skills=("estimate_calc", "vor", "tender_docs", "drawings_read", "bep"),
        documentation_sections=("smetа", "pos", "gp", "other"),
        object_types=("multi_residential", "public", "commercial", "industrial", "any"),
        normative_docs=("gost", "sp", "urban_code", "fz_384"),
        ai_tools=("chatgpt", "claude", "gemini", "none"),
    ),
)


PROGRAM_TO_TRACK: dict[str, str] = {
    # pgs
    "bach_pgs": "pgs",
    "bach_structures": "pgs",
    "bach_building_design": "pgs",
    "spec_unique_buildings": "pgs",
    "mag_pgs": "pgs",
    "mag_civil_construction": "pgs",
    "mag_civil_engineering_en": "pgs",
    "mag_construction_tech": "pgs",
    "mag_tech_op_reconstruction": "pgs",
    # architecture
    "bach_arch_design": "architecture",
    "mag_arch_creative": "architecture",
    "mag_arch_computational": "architecture",
    "mag_arch_sustainable": "architecture",
    "mag_arch_env_design": "architecture",
    # urban_planning
    "bach_urban_planning": "urban_planning",
    "mag_urban_planning": "urban_planning",
    "mag_territorial_planning": "urban_planning",
    # roads_bridges
    "bach_road_bridges_tunnels": "roads_bridges",
    "bach_auto_roads": "roads_bridges",
    "spec_road_recovery": "roads_bridges",
    "mag_auto_roads": "roads_bridges",
    "mag_highways": "roads_bridges",
    # engineering_systems
    "bach_water_supply_mgmt": "engineering_systems",
    "bach_heat_gas_vent": "engineering_systems",
    "mag_water_supply": "engineering_systems",
    "mag_heat_gas_vent": "engineering_systems",
    "mag_electrical_systems": "engineering_systems",
    # geodesy_cadastre
    "spec_applied_geodesy": "geodesy_cadastre",
    # digital_bim
    "bach_inf_modeling_urban": "digital_bim",
    "bach_digital_civil": "digital_bim",
    "mag_inf_modeling_ai": "digital_bim",
    "mag_digital_design": "digital_bim",
    "mag_ai_construction": "digital_bim",
    "mag_project_mgmt_digital": "digital_bim",
    # expertise_supervision
    "bach_customs_expertise": "expertise_supervision",
    "bach_supervision_quality": "expertise_supervision",
    "bach_real_estate_mgmt": "expertise_supervision",
    "mag_customs_expertise": "expertise_supervision",
    "mag_forensic_expertise": "expertise_supervision",
    "mag_supervision": "expertise_supervision",
    # materials
    "bach_materials_prod": "materials",
    "mag_materials_prod": "materials",
    "mag_innovative_materials": "materials",
    "mag_tech_entrepreneurship": "materials",
    # restoration
    "bach_restoration": "restoration",
    "mag_arch_heritage": "restoration",
    # landscape
    "bach_landscape_design": "landscape",
    # construction_management
    "mag_invest_construction": "construction_management",
}


PRACTICE_GOAL_BY_LEVEL: dict[str, tuple[str, ...]] = {
    "bachelor": ("real_experience", "choose_direction", "close_practice", "find_job"),
    "specialist": ("real_experience", "choose_direction", "close_practice", "find_job"),
    "master": ("real_experience", "find_job", "close_practice"),
}


CONTINUE_AFTER_BY_LEVEL: dict[str, tuple[str, ...]] = {
    "bachelor": ("yes_with_studies", "no_just_practice", "yes_full_employment"),
    "specialist": ("yes_with_studies", "no_just_practice", "yes_full_employment"),
    "master": ("yes_full_employment", "yes_with_studies", "no_just_practice"),
}


SLUG_TO_TRACK: dict[str, Track] = {t.slug: t for t in TRACKS}


# ─── Public helpers ─────────────────────────────────────────────────


def track_for_program(program_slug: str) -> Track | None:
    return SLUG_TO_TRACK.get(PROGRAM_TO_TRACK.get(program_slug, ""))


def is_valid_slug(slug: str) -> bool:
    return slug in SLUG_TO_TRACK


def _track_dict(t: Track) -> dict:
    return {
        "slug": t.slug,
        "name": t.name,
        "roles": list(t.roles),
        "tool_families": list(t.tool_families),
        "specialized_skills": list(t.specialized_skills),
        "documentation_sections": list(t.documentation_sections),
        "object_types": list(t.object_types),
        "normative_docs": list(t.normative_docs),
        "ai_tools": list(t.ai_tools),
    }


def as_options() -> list[dict]:
    return [_track_dict(t) for t in TRACKS]


def program_track_map() -> dict[str, str]:
    return dict(PROGRAM_TO_TRACK)


def practice_goals_by_level() -> dict[str, list[str]]:
    return {lvl: list(v) for lvl, v in PRACTICE_GOAL_BY_LEVEL.items()}


def continue_after_by_level() -> dict[str, list[str]]:
    return {lvl: list(v) for lvl, v in CONTINUE_AFTER_BY_LEVEL.items()}


# ─── Import-time consistency self-test ──────────────────────────────


_TOOL_FAMILIES: frozenset[str] = frozenset(t.family for t in tools.TOOLS)


def _require(condition: bool, message: str) -> None:
    if not condition:
        raise ValueError(f"tracks.py consistency error — {message}")


def _check_track(t: Track) -> None:
    _require(all(roles.is_valid_slug(s) for s in t.roles), f"{t.slug}: bad role")
    _require(all(f in _TOOL_FAMILIES for f in t.tool_families), f"{t.slug}: bad tool family")
    _require(all(specialized_skills.is_valid_slug(s) for s in t.specialized_skills),
             f"{t.slug}: bad skill")
    _require(all(documentation_sections.is_valid_slug(s) for s in t.documentation_sections),
             f"{t.slug}: bad doc section")
    _require(all(enums.is_valid_slug(enums.OBJECT_TYPES, s) for s in t.object_types),
             f"{t.slug}: bad object type")
    _require(all(normative_docs.is_valid_slug(s) for s in t.normative_docs),
             f"{t.slug}: bad normative doc")
    _require(all(enums.is_valid_slug(enums.AI_TOOLS, s) for s in t.ai_tools),
             f"{t.slug}: bad ai tool")


def _check_program_coverage() -> None:
    mapped = set(PROGRAM_TO_TRACK)
    known = {p.slug for p in programs.PROGRAMS}
    _require(mapped == known, f"program coverage mismatch: {mapped ^ known}")
    _require(all(v in SLUG_TO_TRACK for v in PROGRAM_TO_TRACK.values()),
             "unknown track in PROGRAM_TO_TRACK")


def _check_levels() -> None:
    for goals in PRACTICE_GOAL_BY_LEVEL.values():
        _require(all(enums.is_valid_slug(enums.PRACTICE_GOALS, s) for s in goals),
                 "bad practice goal")
    for opts in CONTINUE_AFTER_BY_LEVEL.values():
        _require(all(enums.is_valid_slug(enums.CONTINUE_AFTER, s) for s in opts),
                 "bad continue-after option")


def _self_test() -> None:
    for t in TRACKS:
        _check_track(t)
    _check_program_coverage()
    _check_levels()


_self_test()
