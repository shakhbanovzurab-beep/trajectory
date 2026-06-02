"""JSON (de)serialisation of nested record fields for parquet round-tripping.

Lists and dicts (skills, tool levels, required tools, …) are stored as JSON
strings so the parquet schema stays flat and stable across the synthetic
generator and the DB ETL. ``text_vec`` is left as a native list<float>.
"""

from __future__ import annotations

import json

# Every list/dict-valued field across student and vacancy records.
COMPLEX_FIELDS: frozenset[str] = frozenset({
    "target_roles", "tool_levels", "normatives", "doc_sections", "object_types",
    "soft_skills", "ai_tools", "work_format", "required_tools",
    "required_normatives", "documentation_section", "required_soft_skills",
    "target_courses", "cities", "company_type",
})


def to_storage(record: dict) -> dict:
    """Return a copy with COMPLEX_FIELDS JSON-encoded for parquet."""
    out = dict(record)
    for key in COMPLEX_FIELDS & record.keys():
        out[key] = json.dumps(record[key], ensure_ascii=False)
    return out


def from_storage(row: dict) -> dict:
    """Inverse of :func:`to_storage` — decode JSON columns back to objects."""
    out = dict(row)
    for key in COMPLEX_FIELDS & row.keys():
        value = row[key]
        out[key] = json.loads(value) if isinstance(value, str) else value
    return out
