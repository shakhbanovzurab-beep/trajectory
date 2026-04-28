"""Construction software catalogue. Closed list from ТЗ §2 шаг 4.1.

Levels (1-5): 1=Знаком, 2=Базовый, 3=Уверенный, 4=Продвинутый, 5=Эксперт.
"""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class Tool:
    slug: str
    label: str
    family: str  # cad_bim | coordination | analysis | estimating | rendering | graphics | gis | office


TOOLS: tuple[Tool, ...] = (
    # CAD / BIM
    Tool("revit", "Autodesk Revit", "cad_bim"),
    Tool("autocad", "AutoCAD", "cad_bim"),
    Tool("renga", "Renga", "cad_bim"),
    Tool("tekla", "Tekla Structures", "cad_bim"),
    Tool("allplan", "Allplan", "cad_bim"),
    Tool("archicad", "ArchiCAD", "cad_bim"),
    Tool("nanocad", "nanoCAD", "cad_bim"),
    Tool("kompas3d", "Компас-3D", "cad_bim"),
    Tool("civil3d", "Civil 3D", "cad_bim"),
    Tool("inventor", "Inventor", "cad_bim"),
    # Coordination
    Tool("navisworks", "Navisworks", "coordination"),
    Tool("solibri", "Solibri", "coordination"),
    Tool("bimcollab", "BIMcollab", "coordination"),
    Tool("pilot_bim", "Pilot-BIM", "coordination"),
    # Analysis / structural
    Tool("scad", "SCAD", "analysis"),
    Tool("lira_sapr", "Lira-SAPR", "analysis"),
    Tool("plaxis", "Plaxis", "analysis"),
    Tool("midas", "MIDAS", "analysis"),
    Tool("ansys", "Ansys", "analysis"),
    # Estimating / construction control
    Tool("grand_smeta", "ГРАНД-Смета", "estimating"),
    Tool("smeta_ru", "Smeta.ru", "estimating"),
    Tool("hector", "Гектор", "estimating"),
    Tool("1c_podryadchik", "1С: Подрядчик", "estimating"),
    # Rendering / 3D
    Tool("3dsmax", "3ds Max", "rendering"),
    Tool("blender", "Blender", "rendering"),
    Tool("twinmotion", "Twinmotion", "rendering"),
    Tool("lumion", "Lumion", "rendering"),
    Tool("enscape", "Enscape", "rendering"),
    Tool("d5_render", "D5 Render", "rendering"),
    Tool("corona", "Corona", "rendering"),
    Tool("vray", "V-Ray", "rendering"),
    Tool("unreal_engine", "Unreal Engine", "rendering"),
    Tool("sketchup", "SketchUp", "rendering"),
    # Graphics & presentation
    Tool("photoshop", "Adobe Photoshop", "graphics"),
    Tool("illustrator", "Adobe Illustrator", "graphics"),
    Tool("indesign", "Adobe InDesign", "graphics"),
    Tool("figma", "Figma", "graphics"),
    Tool("procreate", "Procreate", "graphics"),
    Tool("krita", "Krita", "graphics"),
    Tool("powerpoint", "MS PowerPoint", "graphics"),
    # GIS / geodesy
    Tool("arcgis", "ArcGIS", "gis"),
    Tool("qgis", "QGIS", "gis"),
    Tool("zulu", "Zulu", "gis"),
    Tool("autocad_map", "AutoCAD Map", "gis"),
    Tool("credo", "Credo", "gis"),
    Tool("leica_infinity", "Leica Infinity", "gis"),
    # Office / general
    Tool("excel", "MS Excel (продвинутый)", "office"),
    Tool("power_bi", "Power BI", "office"),
    Tool("notion", "Notion", "office"),
    Tool("miro", "Miro", "office"),
    Tool("trello", "Trello", "office"),
)


SLUG_TO_TOOL: dict[str, Tool] = {t.slug: t for t in TOOLS}

LEVEL_LABELS: tuple[str, ...] = (
    "",  # 0 — not selected
    "Знаком",
    "Базовый",
    "Уверенный",
    "Продвинутый",
    "Эксперт",
)


def is_valid_slug(slug: str) -> bool:
    return slug in SLUG_TO_TOOL


def is_valid_level(level: int) -> bool:
    return 1 <= level <= 5


def as_options() -> list[dict]:
    return [{"slug": t.slug, "label": t.label, "family": t.family} for t in TOOLS]


def levels_as_options() -> list[dict]:
    return [{"value": i, "label": LEVEL_LABELS[i]} for i in range(1, 6)]
