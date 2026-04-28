"""Normative documents knowledge catalogue. From ТЗ §2 шаг 5.2."""

from __future__ import annotations

from dataclasses import dataclass


@dataclass(frozen=True)
class NormativeDoc:
    slug: str
    label: str


NORMATIVE_DOCS: tuple[NormativeDoc, ...] = (
    NormativeDoc("gost", "ГОСТ"),
    NormativeDoc("sp", "СП (Своды правил)"),
    NormativeDoc("snip", "СНиП"),
    NormativeDoc("spds", "СПДС"),
    NormativeDoc("fz_384", "ФЗ-384 (Технический регламент)"),
    NormativeDoc("urban_code", "Градостроительный кодекс"),
    NormativeDoc("land_code", "Земельный кодекс"),
    NormativeDoc("zoning_rules", "Правила землепользования"),
)


SLUG_TO_NORMATIVE: dict[str, NormativeDoc] = {n.slug: n for n in NORMATIVE_DOCS}


def is_valid_slug(slug: str) -> bool:
    return slug in SLUG_TO_NORMATIVE


def as_options() -> list[dict]:
    return [{"slug": n.slug, "label": n.label} for n in NORMATIVE_DOCS]
