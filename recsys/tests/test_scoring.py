"""Content-affinity scorer: must-tool hard filter and direction signal."""

from __future__ import annotations

from recsys import scoring


def test_must_tool_hard_filter_zeroes_tool_score():
    student = {"tool_levels": {"revit": 1}}
    vacancy = {"required_tools": [{"tool_slug": "revit", "min_level": 4, "must": True}]}
    assert scoring.tool_score(student["tool_levels"], vacancy["required_tools"]) == 0.0


def test_matching_direction_beats_mismatch():
    vac = {"direction": "architect", "required_tools": [{"tool_slug": "archicad", "min_level": 2}]}
    match = {"target_roles": ["architect"], "tool_levels": {"archicad": 4}}
    miss = {"target_roles": ["geodesist"], "tool_levels": {"qgis": 4}}
    assert scoring.affinity(match, vac) > scoring.affinity(miss, vac)


def test_affinity_bounded():
    s = {"target_roles": ["architect"], "tool_levels": {"archicad": 5}, "work_format": ["remote"]}
    v = {"direction": "architect", "required_tools": [{"tool_slug": "archicad", "min_level": 3}],
         "work_format": ["remote"]}
    assert 0.0 <= scoring.affinity(s, v) <= 1.0
