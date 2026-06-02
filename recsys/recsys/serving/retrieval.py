"""faiss ANN index helpers — cosine via inner product over L2-normalized vectors.

HNSW keeps query latency sub-10 ms from 10k to ~1M items while supporting
incremental adds, so the index can be upserted as vacancies/students change
without a full rebuild between retrains.
"""

from __future__ import annotations

from pathlib import Path

import faiss
import numpy as np

_HNSW_NEIGHBORS = 32


def build_index(embeddings: np.ndarray) -> faiss.Index:
    """Build an HNSW inner-product index over already-normalized embeddings."""
    dim = embeddings.shape[1]
    index = faiss.IndexHNSWFlat(dim, _HNSW_NEIGHBORS, faiss.METRIC_INNER_PRODUCT)
    index.hnsw.efConstruction = 80
    index.add(np.ascontiguousarray(embeddings, dtype=np.float32))
    return index


def save_index(index: faiss.Index, path: Path) -> None:
    faiss.write_index(index, str(path))


def load_index(path: Path) -> faiss.Index:
    return faiss.read_index(str(path))


def search(index: faiss.Index, queries: np.ndarray, top_n: int) -> tuple[np.ndarray, np.ndarray]:
    """Return (scores, row_indices) for each query row."""
    q = np.ascontiguousarray(queries, dtype=np.float32)
    index.hnsw.efSearch = max(top_n * 2, 64)
    scores, idx = index.search(q, top_n)
    return scores, idx
