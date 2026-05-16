import logging
from collections import Counter

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.skill import SkillRelationship
from app.models.vacancy import Vacancy
from app.services.cache_service import cache_get, cache_set, cache_delete_pattern

logger = logging.getLogger(__name__)

# Construction-industry skill clusters. Each cluster lists substrings; a skill
# is assigned to the first cluster whose keyword it contains. Order matters —
# specific clusters precede the broader ones they would otherwise collapse into.
SKILL_GROUPS: dict[str, tuple[str, ...]] = {
    "bim": (
        "bim", "navisworks", "solibri", "ifc", "информационное модел",
        "информационного модел", "цифровая модель", "lod",
    ),
    "cad": (
        "autocad", "автокад", "revit", "ревит", "archicad", "архикад",
        "nanocad", "нанокад", "civil 3d", "tekla", "renga", "ренга",
        "scad", "lira", "лира", "компас", "autodesk", "model studio",
        "allplan", "sketchup", "3ds max", "сапр",
    ),
    "estimate": (
        "смет", "кс-2", "кс-3", "кс-6", "кс2", "кс3", "гэсн", "фер", "тер ",
        "гранд-смета", "гранд смета", "ценообразован", "ресурсный метод",
        "smeta", "накладные расходы",
    ),
    "docs": (
        "проектн", "проектирован", "чертеж", "рабочая документ",
        "рабочей документ", "исполнительн", "документац", "нормоконтроль",
        "пд и рд", "согласование проект", "оформление документ", "стадия п",
        "работа с документ", "документальн", "ппр", "производства работ",
    ),
    "engineering": (
        "овик", "отоплен", "вентиляц", "кондиционир", "водоснабж",
        "водоотвед", "канализац", "электроснабж", "теплоснабж",
        "инженерн систем", "инженерные систем", "инженерных систем",
        "слаботочн", "наружные сети", "эом",
    ),
    "geo": (
        "геодез", "топограф", "изыскан", "credo", "кредо", "нивелир",
        "тахеометр", "gnss", "кадастр", "межеван", "съёмка", "съемка",
    ),
    "site": (
        "строительн", "строительств", "строительно-монтажн", "смр", "монтаж",
        "ремонт", "отделочн", "технадзор", "строительный контроль",
        "технический надзор", "авторский надзор", "календарный план",
        "генподряд", "генеральный подряд", "подряд", "прораб",
        "ввод в эксплуатац", "охрана труда", "контроль качеств",
        "планирование", "организационно-технолог",
    ),
    "office": (
        "ms word", "ms excel", "ms office", "microsoft office", "excel",
        "word", "outlook", "powerpoint", "1с", "оргтехник", "пользователь пк",
        "деловая переписк", "документооборот", "электронная почта",
    ),
    "soft": (
        "коллектив", "организаторск", "большим объёмом", "большим объемом",
        "многозадачн", "ответственн", "коммуникаб", "коммуникац",
        "работа в команде", "обучаемость", "внимательность", "грамотная речь",
        "стрессоустойч", "организация работы", "деловое общение",
        "принимать решения", "сбор и анализ", "высшее образование",
    ),
}

CACHE_TTL = 600


def _get_group(skill: str) -> str:
    sl = skill.lower()
    for group, keywords in SKILL_GROUPS.items():
        if any(kw in sl for kw in keywords):
            return group
    return "other"


async def get_skill_graph(db: AsyncSession) -> dict:
    cache_key = "skill_graph"
    cached = await cache_get(cache_key)
    if cached:
        return cached

    # 1) Get relationships (1 query)
    rels = await db.execute(select(SkillRelationship).where(SkillRelationship.co_occurrence_count > 2))
    relationships = rels.scalars().all()

    skill_set: set[str] = set()
    links = []
    for r in relationships:
        skill_set.add(r.skill_a)
        skill_set.add(r.skill_b)
        links.append({"source": r.skill_a, "target": r.skill_b, "weight": r.co_occurrence_count})

    # 2) Count skill occurrences in ONE pass (1 query instead of N)
    skills_result = await db.execute(select(Vacancy.key_skills).where(Vacancy.archived == False))
    skill_counts: Counter[str] = Counter()
    for (skills_list,) in skills_result.fetchall():
        if skills_list:
            for s in skills_list:
                if s in skill_set:
                    skill_counts[s] += 1

    nodes = [{"id": skill, "group": _get_group(skill), "val": skill_counts.get(skill, 0)} for skill in skill_set]

    result = {"nodes": nodes, "links": links}
    await cache_set(cache_key, result, CACHE_TTL)
    return result


async def invalidate_cache():
    await cache_delete_pattern("skill_graph*")
