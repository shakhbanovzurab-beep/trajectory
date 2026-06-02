"""Parquet serde round-trip and funnel monotonicity."""

from __future__ import annotations

import numpy as np

from recsys.data import funnel
from recsys.serde import from_storage, to_storage


def test_serde_roundtrip_preserves_nested_fields():
    rec = {"target_roles": ["bim_modeller"], "tool_levels": {"revit": 5}, "course": 3}
    restored = from_storage(to_storage(rec))
    assert restored["target_roles"] == ["bim_modeller"]
    assert restored["tool_levels"] == {"revit": 5}
    assert restored["course"] == 3


def test_high_affinity_yields_more_positives_than_low():
    rng = np.random.default_rng(0)
    high = sum(len(funnel.simulate(rng, "s", "v", 0.95, 1)[0]) for _ in range(200))
    low = sum(len(funnel.simulate(rng, "s", "v", 0.05, 1)[0]) for _ in range(200))
    # high affinity should produce richer interaction chains on average
    assert high > low


def test_low_affinity_can_produce_outcomes_rarely():
    rng = np.random.default_rng(1)
    outcomes = sum(len(funnel.simulate(rng, "s", "v", 0.05, 1)[1]) for _ in range(200))
    applies = sum(len(funnel.simulate(rng, "s", "v", 0.95, 1)[1]) for _ in range(200))
    assert applies > outcomes
