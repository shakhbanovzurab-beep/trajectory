"""CatBoost model registry — load, cache, and hot-reload active model.

Models are stored as .cbm files under MODEL_DIR.
The active model is determined by querying the ml_models table.
"""

from __future__ import annotations

import logging
import os
from pathlib import Path
from typing import Any

logger = logging.getLogger(__name__)

MODEL_DIR = Path(os.environ.get("MODEL_DIR", "/var/lib/trajectory/models"))

# Module-level cache: name -> (model object, version)
_cache: dict[str, tuple[Any, int]] = {}


def model_path(name: str, version: int) -> Path:
    return MODEL_DIR / name / f"{version}.cbm"


def save_model(model: Any, name: str, version: int) -> Path:
    path = model_path(name, version)
    path.parent.mkdir(parents=True, exist_ok=True)
    model.save_model(str(path))
    logger.info("Saved model %s v%d → %s", name, version, path)
    return path


def load_from_path(path: str) -> Any:
    """Load a CatBoost model from an absolute path. Returns None on error."""
    try:
        from catboost import CatBoostRanker  # type: ignore[import]
        m = CatBoostRanker()
        m.load_model(path)
        return m
    except Exception as exc:
        logger.warning("Failed to load model from %s: %s", path, exc)
        return None


def load_active(name: str, version: int, path: str) -> bool:
    """Load and cache a model by name+version+path. Returns True on success."""
    model = load_from_path(path)
    if model is None:
        return False
    _cache[name] = (model, version)
    logger.info("Loaded model %s v%d into cache", name, version)
    return True


def has_active(name: str) -> bool:
    return name in _cache


def get(name: str) -> Any | None:
    entry = _cache.get(name)
    return entry[0] if entry else None


def get_version(name: str) -> int | None:
    entry = _cache.get(name)
    return entry[1] if entry else None


def unload(name: str) -> None:
    _cache.pop(name, None)
