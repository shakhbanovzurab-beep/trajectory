"""Shared parquet → tensor loading for both trainers and the evaluator."""

from __future__ import annotations

import numpy as np
import pandas as pd

from recsys.config import settings
from recsys.data.schemas import POSITIVE_ACTIONS
from recsys.features.encoders import encode_student, encode_vacancy
from recsys.serde import from_storage

_STRONG_POSITIVES = {"apply", "favorite", "like"}


def load_records(name: str) -> list[dict]:
    """Read a parquet table and decode JSON-encoded nested columns."""
    df = pd.read_parquet(settings.data_dir / f"{name}.parquet")
    return [from_storage(row) for row in df.to_dict("records")]


def build_matrices(records: list[dict], *, is_student: bool) -> tuple[np.ndarray, np.ndarray, list[str]]:
    """Return (structured_features, text_vectors, id_order)."""
    encode = encode_student if is_student else encode_vacancy
    id_key = "student_id" if is_student else "vacancy_id"
    feats = np.stack([encode(r) for r in records]).astype(np.float32)
    text = np.stack([np.asarray(r["text_vec"], dtype=np.float32) for r in records])
    ids = [r[id_key] for r in records]
    return feats, text, ids


def index_of(ids: list[str]) -> dict[str, int]:
    return {sid: i for i, sid in enumerate(ids)}


def positive_pairs(interactions: list[dict]) -> list[tuple[str, str]]:
    """Strong implicit-positive (student, vacancy) pairs for retrieval training."""
    seen: set[tuple[str, str]] = set()
    for row in interactions:
        if row["action"] in _STRONG_POSITIVES:
            seen.add((row["student_id"], row["vacancy_id"]))
    return sorted(seen)


def all_positive_pairs(interactions: list[dict]) -> set[tuple[str, str]]:
    """Every non-negative interaction — used to mask negatives during eval."""
    return {
        (r["student_id"], r["vacancy_id"])
        for r in interactions if r["action"] in POSITIVE_ACTIONS
    }


def split_by_student(
    pairs: list[tuple[str, str]], val_frac: float, seed: int,
) -> tuple[list, list]:
    """User-stratified split so a student's pairs never straddle train/val."""
    rng = np.random.default_rng(seed)
    students = sorted({s for s, _ in pairs})
    rng.shuffle(students)
    cut = int(len(students) * (1 - val_frac))
    train_set = set(students[:cut])
    train = [p for p in pairs if p[0] in train_set]
    val = [p for p in pairs if p[0] not in train_set]
    return train, val
