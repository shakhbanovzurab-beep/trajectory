"""Aggregate snapshot of all construction catalogues.

Kept as a separate module (not in __init__) so the package init stays empty
and doctor doesn't see a self-cycle from the package re-exporting submodules.
"""

from __future__ import annotations

from app.catalogues.construction import documentation_sections
from app.catalogues.construction import enums
from app.catalogues.construction import normative_docs
from app.catalogues.construction import programs
from app.catalogues.construction import roles
from app.catalogues.construction import specialized_skills
from app.catalogues.construction import tools
from app.catalogues.construction import tracks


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
        "education_levels": programs.levels_as_options(),
        "education_programs": programs.as_options(),
        "ai_tools": enums.options(enums.AI_TOOLS),
        "soft_skills": enums.options(enums.SOFT_SKILLS),
        "practice_goals": enums.options(enums.PRACTICE_GOALS),
        "continue_after": enums.options(enums.CONTINUE_AFTER),
        "tracks": tracks.as_options(),
        "program_track_map": tracks.program_track_map(),
        "practice_goals_by_level": tracks.practice_goals_by_level(),
        "continue_after_by_level": tracks.continue_after_by_level(),
    }
