"""Heuristic rules for the 16 construction roles defined in catalogues.roles.

Pattern mirrors direction_classifier.py — rule scorer is in
direction_classifier_core. The 16 directions are matched to vacancy titles
that the HH parser emits (see parser.SEARCH_QUERIES) and to free-form
employer-posted vacancies.
"""

from __future__ import annotations


VALID_DIRECTIONS_CONSTRUCTION: list[str] = [
    "BIM-моделлер",
    "BIM-автор",
    "BIM-координатор",
    "BIM-менеджер",
    "Помощник ГИПа",
    "Помощник ГАПа",
    "Помощник инженера ПТО",
    "Инженер-проектировщик",
    "Инженер строительного контроля",
    "Сметчик",
    "Геодезист",
    "Визуализатор (3D-художник)",
    "Архитектор",
    "Ландшафтный дизайнер",
    "Дизайнер интерьера",
    "Помощник снабжения",
]


_RULES: dict[str, dict[str, list[str]]] = {
    "BIM-менеджер": {
        "title_phrases": ["bim менеджер", "bim manager", "руководитель bim", "начальник отдела bim"],
        "desc_keywords": ["bep", "стандарт bim", "lod", "координация коллизий"],
        "skills": ["bim", "navisworks", "solibri"],
        "exclude_title": ["помощник", "стажер", "стажёр"],
    },
    "BIM-координатор": {
        "title_phrases": ["bim координатор", "bim coordinator"],
        "desc_keywords": ["сводная модель", "координация", "коллизии", "navisworks", "solibri"],
        "skills": ["navisworks", "solibri", "bimcollab", "pilot-bim"],
        "exclude_title": [],
    },
    "BIM-автор": {
        "title_phrases": ["bim автор", "bim-автор", "ведущий bim"],
        "desc_keywords": ["авторская модель", "ведущий проектировщик bim"],
        "skills": ["revit", "архитектура", "конструкции"],
        "exclude_title": [],
    },
    "BIM-моделлер": {
        "title_phrases": [
            "bim моделлер", "bim-моделлер", "bim специалист",
            "bim modeller", "bim modeler",
        ],
        "desc_keywords": ["bim-модель", "семейства revit", "параметризация", "lod", "ифс", "ifc"],
        "skills": ["revit", "archicad", "tekla", "renga", "allplan"],
        "exclude_title": [],
    },
    "Помощник ГИПа": {
        "title_phrases": ["помощник гип", "ассистент гип"],
        "desc_keywords": ["главный инженер проекта", "координация разделов"],
        "skills": [],
        "exclude_title": [],
    },
    "Помощник ГАПа": {
        "title_phrases": ["помощник гап", "ассистент гап"],
        "desc_keywords": ["главный архитектор проекта"],
        "skills": [],
        "exclude_title": [],
    },
    "Помощник инженера ПТО": {
        "title_phrases": ["помощник пто", "помощник инженера пто", "пто стажер", "пто стажёр"],
        "desc_keywords": [
            "пто", "производственно-технический отдел",
            "исполнительная документация", "акты скрытых работ",
        ],
        "skills": ["автокад", "autocad", "1с"],
        "exclude_title": [],
    },
    "Инженер-проектировщик": {
        "title_phrases": [
            "инженер-проектировщик", "инженер проектировщик",
            "проектировщик кж", "проектировщик км", "проектировщик ов", "проектировщик вк",
            "проектировщик пгс", "конструктор зданий",
        ],
        "desc_keywords": ["проектная документация", "рабочая документация", "ар", "кр", "иос"],
        "skills": ["autocad", "revit", "scad", "lira-sapr"],
        "exclude_title": [],
    },
    "Инженер строительного контроля": {
        "title_phrases": ["строительный контроль", "стройконтроль", "технический надзор"],
        "desc_keywords": ["приёмка", "акты скрытых", "качество смр"],
        "skills": [],
        "exclude_title": [],
    },
    "Сметчик": {
        "title_phrases": [
            "сметчик", "инженер-сметчик", "помощник сметчика",
            "ведущий сметчик", "специалист по сметам",
        ],
        "desc_keywords": ["смета", "сметная документация", "тер", "фер", "гэсн"],
        "skills": ["гранд-смета", "smeta.ru", "гектор"],
        "exclude_title": [],
    },
    "Геодезист": {
        "title_phrases": [
            "геодезист", "помощник геодезиста", "геодезист-стажёр",
            "инженер геодезист", "топограф",
        ],
        "desc_keywords": ["топосъёмка", "нивелирование", "тахеометр", "gnss"],
        "skills": ["credo", "autocad", "leica"],
        "exclude_title": [],
    },
    "Визуализатор (3D-художник)": {
        "title_phrases": [
            "визуализатор", "3d художник", "3d artist",
            "архитектурная визуализация", "render artist",
        ],
        "desc_keywords": ["рендер", "визуализация", "lumion", "twinmotion", "corona", "v-ray"],
        "skills": ["3ds max", "blender", "twinmotion", "lumion", "d5 render", "v-ray", "corona"],
        "exclude_title": [],
    },
    "Архитектор": {
        "title_phrases": [
            "архитектор", "помощник архитектора", "стажёр архитектор",
            "архитектор-стажёр", "ведущий архитектор",
        ],
        "desc_keywords": ["архитектурное проектирование", "ар", "концепция", "эскиз"],
        "skills": ["archicad", "revit", "autocad", "sketchup"],
        "exclude_title": ["bim модел", "bim-модел"],
    },
    "Ландшафтный дизайнер": {
        "title_phrases": ["ландшафтный дизайнер", "ландшафтный архитектор"],
        "desc_keywords": ["благоустройство", "ландшафт", "озеленение"],
        "skills": ["sketchup", "lumion"],
        "exclude_title": [],
    },
    "Дизайнер интерьера": {
        "title_phrases": ["дизайнер интерьера", "интерьер-дизайнер"],
        "desc_keywords": ["интерьер", "коллажи", "мудборд"],
        "skills": ["3ds max", "sketchup", "photoshop"],
        "exclude_title": [],
    },
    "Помощник снабжения": {
        "title_phrases": ["снабжение", "снабженец", "специалист по закупкам стройматериалов"],
        "desc_keywords": ["закупки", "поставки", "склад"],
        "skills": ["1с"],
        "exclude_title": [],
    },
}


_CHECK_ORDER: list[str] = [
    "BIM-менеджер",
    "BIM-координатор",
    "BIM-автор",
    "BIM-моделлер",
    "Помощник ГИПа",
    "Помощник ГАПа",
    "Помощник инженера ПТО",
    "Сметчик",
    "Геодезист",
    "Визуализатор (3D-художник)",
    "Инженер строительного контроля",
    "Дизайнер интерьера",
    "Ландшафтный дизайнер",
    "Архитектор",
    "Помощник снабжения",
    "Инженер-проектировщик",
]


def get_rules() -> dict[str, dict[str, list[str]]]:
    return _RULES


def get_check_order() -> list[str]:
    return _CHECK_ORDER
