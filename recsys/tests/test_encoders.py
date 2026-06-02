"""Encoder dimensions, determinism and cold-start coverage."""

from __future__ import annotations

import numpy as np

from recsys.features.encoders import (
    STUDENT_FEAT_DIM,
    VACANCY_FEAT_DIM,
    encode_student,
    encode_vacancy,
    feature_coverage,
)


def test_student_vector_dim_and_determinism():
    rec = {"target_roles": ["bim_modeller"], "tool_levels": {"revit": 5}, "course": 3}
    v1 = encode_student(rec)
    v2 = encode_student(rec)
    assert v1.shape == (STUDENT_FEAT_DIM,)
    assert np.array_equal(v1, v2)


def test_vacancy_vector_dim():
    rec = {"direction": "architect", "required_tools": [{"tool_slug": "revit", "min_level": 3}]}
    assert encode_vacancy(rec).shape == (VACANCY_FEAT_DIM,)


def test_tool_level_is_normalized():
    full = encode_student({"tool_levels": {"revit": 5}})
    half = encode_student({"tool_levels": {"revit": 1}})
    assert full.max() == 1.0
    assert 0.0 < half.max() < 1.0


def test_empty_profile_has_low_coverage():
    assert feature_coverage({}, is_student=True) == 0.0
    rich = {"target_roles": ["architect"], "tool_levels": {"revit": 4}, "course": 2}
    assert feature_coverage(rich, is_student=True) > 0.0
