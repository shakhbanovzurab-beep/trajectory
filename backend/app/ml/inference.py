"""CatBoost inference — predict relevance scores for (user, vacancy) batches."""

from __future__ import annotations

import logging
from typing import Any

import numpy as np

from app.ml import model_registry
from app.ml.feature_builder import (
    ALL_FEATURES,
    build_row,
    build_batch,
)

logger = logging.getLogger(__name__)

_RANKER_NAME = "ranker_v1"


def predict_batch(
    feature_rows: list[dict[str, Any]],
) -> np.ndarray | None:
    """Return predicted scores for a batch of feature dicts.

    Returns None if the model is not loaded (caller should fall back to heuristic).
    Scores are raw CatBoost outputs — higher = more relevant.
    """
    model = model_registry.get(_RANKER_NAME)
    if model is None:
        return None
    if not feature_rows:
        return np.array([])

    try:
        numerics, cats = build_batch(feature_rows)
        import pandas as pd  # type: ignore[import]
        df = pd.DataFrame(feature_rows, columns=ALL_FEATURES)
        scores = model.predict(df)
        return np.asarray(scores, dtype=float)
    except Exception as exc:
        logger.warning("CatBoost inference error: %s", exc)
        return None


def score_single(
    cosine_dist: float,
    vacancy: dict[str, Any],
    user_profile: dict[str, Any],
    behavioral: float = 0.3,
    employer_invite_count: int = 0,
) -> float | None:
    """Score a single (user, vacancy) pair. Returns None on fallback."""
    row = build_row(cosine_dist, vacancy, user_profile, behavioral, employer_invite_count)
    result = predict_batch([row])
    if result is None or len(result) == 0:
        return None
    return float(result[0])
