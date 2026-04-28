"""Aggregate snapshot of all construction catalogues.

Kept as a separate module (not in __init__) so the package init stays empty
and doctor doesn't see a self-cycle from the package re-exporting submodules.
"""

from __future__ import annotations

from app.catalogues.construction import documentation_sections
from app.catalogues.construction import enums
from app.catalogues.construction import normative_docs
from app.catalogues.construction import roles
from app.catalogues.construction import specialized_skills
from app.catalogues.construction import tools


def all_catalogues() -> dict:
    return {
        "roles": roles.as_options(),
        "tools": tools.as_options(),
        "tool_levels": tools.levels_as_options(),
        "specialized_skills": specialized_skills.as_options(),
        "normative_docs": normative_docs.as_options(),
        "documentation_sections": documentation_sections.as_options(),
        "position_types": enums.options(enums.POSITION_TYPES),
        "work_formats": enums.options(enums.WORK_FORMATS),
        "object_types": enums.options(enums.OBJECT_TYPES),
        "direction_programs": enums.options(enums.DIRECTION_PROGRAMS),
        "ai_tools": enums.options(enums.AI_TOOLS),
        "soft_skills": enums.options(enums.SOFT_SKILLS),
    }
