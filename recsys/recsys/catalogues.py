"""Closed construction-domain vocabularies.

Self-contained copy of the platform catalogues
(``backend/app/catalogues/construction/``) so the recsys service has no runtime
dependency on the backend package. Slugs are kept identical to the backend so
the ETL exporter (Stage 4) maps real rows onto the same feature space.
"""

from __future__ import annotations

# ── Roles (student target / vacancy direction) ──────────────────────
ROLE_SLUGS: tuple[str, ...] = (
    "bim_modeller", "bim_author", "bim_coordinator", "bim_manager",
    "assistant_gip", "assistant_gap", "assistant_pto", "designer_engineer",
    "construction_control", "smetcheek", "geodesist", "visualizer",
    "architect", "landscape_designer", "interior_designer", "assistant_supply",
    "assistant_marketer", "road_engineer", "mep_engineer", "expert_engineer",
    "project_administrator", "lab_technologist", "cadastral_engineer",
    "urban_planner", "restoration_architect",
)

# role -> family, used by the synthetic generator to keep profiles coherent
ROLE_FAMILY: dict[str, str] = {
    "bim_modeller": "bim", "bim_author": "bim", "bim_coordinator": "bim",
    "bim_manager": "bim", "assistant_gip": "design", "assistant_gap": "design",
    "assistant_pto": "site", "designer_engineer": "design",
    "construction_control": "site", "smetcheek": "estimating",
    "geodesist": "survey", "visualizer": "viz", "architect": "architecture",
    "landscape_designer": "landscape", "interior_designer": "interior",
    "assistant_supply": "supply", "assistant_marketer": "marketing",
    "road_engineer": "design", "mep_engineer": "design", "expert_engineer": "site",
    "project_administrator": "design", "lab_technologist": "site",
    "cadastral_engineer": "survey", "urban_planner": "architecture",
    "restoration_architect": "architecture",
}

# ── Tools (proficiency 1-5) grouped by family ───────────────────────
TOOL_FAMILIES: dict[str, tuple[str, ...]] = {
    "cad_bim": ("revit", "autocad", "renga", "tekla", "allplan", "archicad",
                "nanocad", "kompas3d", "civil3d", "inventor"),
    "coordination": ("navisworks", "solibri", "bimcollab", "pilot_bim"),
    "analysis": ("scad", "lira_sapr", "plaxis", "midas", "ansys"),
    "estimating": ("grand_smeta", "smeta_ru", "hector", "1c_podryadchik"),
    "rendering": ("3dsmax", "blender", "twinmotion", "lumion", "enscape",
                  "d5_render", "corona", "vray", "unreal_engine", "sketchup"),
    "graphics": ("photoshop", "illustrator", "indesign", "figma", "procreate",
                 "krita", "powerpoint"),
    "gis": ("arcgis", "qgis", "zulu", "autocad_map", "credo", "leica_infinity"),
    "office": ("excel", "power_bi", "notion", "miro", "trello"),
}
TOOL_SLUGS: tuple[str, ...] = tuple(s for fam in TOOL_FAMILIES.values() for s in fam)

# Which tool families each role family leans on (drives coherent synthetic skills)
FAMILY_TOOL_FAMILIES: dict[str, tuple[str, ...]] = {
    "bim": ("cad_bim", "coordination", "office"),
    "design": ("cad_bim", "analysis", "office"),
    "site": ("cad_bim", "estimating", "office"),
    "estimating": ("estimating", "office", "cad_bim"),
    "survey": ("gis", "cad_bim", "office"),
    "viz": ("rendering", "graphics", "cad_bim"),
    "architecture": ("cad_bim", "rendering", "graphics"),
    "landscape": ("cad_bim", "rendering", "gis"),
    "interior": ("rendering", "graphics", "cad_bim"),
    "supply": ("office", "estimating"),
    "marketing": ("graphics", "office"),
}

# ── Other closed vocabularies ───────────────────────────────────────
NORMATIVE_SLUGS: tuple[str, ...] = (
    "gost", "sp", "snip", "spds", "fz_384", "urban_code", "land_code",
    "zoning_rules",
)
DOC_SECTION_SLUGS: tuple[str, ...] = (
    "ar", "kr", "kj", "km", "gp", "pzu", "ios1", "ios2", "ios3", "ios4",
    "ios5", "ios6", "auto_roads", "pos", "smeta", "other",
)
OBJECT_TYPE_SLUGS: tuple[str, ...] = (
    "residential", "commercial", "industrial", "infrastructure",
    "social", "transport", "engineering_networks", "landscape", "restoration",
)
SOFT_SKILL_SLUGS: tuple[str, ...] = (
    "communication", "teamwork", "responsibility", "time_management",
    "attention_detail", "learnability", "stress_resistance", "initiative",
)
AI_TOOL_SLUGS: tuple[str, ...] = (
    "chatgpt", "claude", "copilot", "midjourney", "yandex_gpt", "gigachat",
)
WORK_FORMAT_SLUGS: tuple[str, ...] = ("office", "remote", "hybrid")

# Which doc sections / object types each role family touches
FAMILY_DOC_SECTIONS: dict[str, tuple[str, ...]] = {
    "bim": ("ar", "kr", "kj", "km"), "design": ("kr", "kj", "km", "ios4"),
    "site": ("pos", "smeta", "kr"), "estimating": ("smeta", "pos"),
    "survey": ("gp", "pzu", "auto_roads"), "viz": ("ar", "gp"),
    "architecture": ("ar", "gp", "pzu"), "landscape": ("gp", "pzu"),
    "interior": ("ar",), "supply": ("smeta",), "marketing": ("other",),
}
FAMILY_OBJECT_TYPES: dict[str, tuple[str, ...]] = {
    "bim": ("residential", "commercial", "industrial"),
    "design": ("residential", "industrial", "engineering_networks"),
    "site": ("residential", "commercial", "transport"),
    "estimating": ("residential", "commercial", "social"),
    "survey": ("infrastructure", "transport", "engineering_networks"),
    "viz": ("residential", "commercial", "social"),
    "architecture": ("residential", "social", "restoration"),
    "landscape": ("landscape", "social"),
    "interior": ("residential", "commercial"),
    "supply": ("industrial", "commercial"), "marketing": ("commercial",),
}


def all_vocabs() -> dict[str, tuple[str, ...]]:
    """Return every multi-hot vocabulary keyed by feature name."""
    return {
        "target_roles": ROLE_SLUGS,
        "tools": TOOL_SLUGS,
        "normatives": NORMATIVE_SLUGS,
        "doc_sections": DOC_SECTION_SLUGS,
        "object_types": OBJECT_TYPE_SLUGS,
        "soft_skills": SOFT_SKILL_SLUGS,
        "ai_tools": AI_TOOL_SLUGS,
        "work_format": WORK_FORMAT_SLUGS,
    }
