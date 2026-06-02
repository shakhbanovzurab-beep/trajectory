"""Stage-2 re-ranking: faiss retrieval narrows to ~top_n, the GNN head scores
only those, so latency stays low. Falls back to retrieval score when the GNN is
absent or the query node is cold (not in the last graph).
"""

from __future__ import annotations

import numpy as np
import torch

from recsys.serving.registry import ServingModels
from recsys.serving.retrieval import search


def _to_match_score(value: float) -> int:
    return max(0, min(int(value * 100), 99))


def _sigmoid(x: np.ndarray) -> np.ndarray:
    return 1.0 / (1.0 + np.exp(-x))


@torch.no_grad()
def _gnn_rerank(models, query_emb: np.ndarray, cand_rows: np.ndarray, *, query_is_student: bool) -> np.ndarray:
    """Score candidate rows with the GNN ranking head; query_emb is the node emb."""
    gnn = models.gnn
    cand_key = "vacancy" if query_is_student else "student"
    cand_emb = torch.from_numpy(gnn[cand_key][cand_rows])
    q = torch.from_numpy(query_emb).unsqueeze(0).expand(len(cand_rows), -1)
    s_emb, v_emb = (q, cand_emb) if query_is_student else (cand_emb, q)
    return _sigmoid(gnn["head"](s_emb, v_emb).numpy())


def _query_node(models: ServingModels, entity_id: str | None, *, is_student: bool):
    """Return the GNN node embedding for a known entity, or None if cold."""
    if models.gnn is None or entity_id is None:
        return None
    row = models.student_row(entity_id) if is_student else models.vacancy_row(entity_id)
    if row is None:
        return None
    key = "student" if is_student else "vacancy"
    return models.gnn[key][row]


def _rank(
    models: ServingModels, query_vec: np.ndarray, index, ids: list[str],
    entity_id: str | None, top_n: int, top_k: int, *, query_is_student: bool,
) -> list[dict]:
    scores, rows = search(index, query_vec.reshape(1, -1), top_n)
    rows, retr = rows[0], scores[0]
    valid = rows >= 0
    rows, retr = rows[valid], retr[valid]

    node = _query_node(models, entity_id, is_student=query_is_student)
    if node is not None:
        final = _gnn_rerank(models, node, rows, query_is_student=query_is_student)
        ranker = "gnn"
    else:
        final = (retr + 1.0) / 2.0  # cosine → 0..1
        ranker = "retrieval"

    order = np.argsort(-final)[:top_k]
    return [
        {"id": ids[int(rows[i])], "score": _to_match_score(float(final[i])), "ranker": ranker}
        for i in order
    ]


def recommend_vacancies(models, query_vec, student_id, top_n, top_k) -> list[dict]:
    return _rank(models, query_vec, models.vacancy_index, models.vacancy_ids,
                 student_id, top_n, top_k, query_is_student=True)


def recommend_students(models, query_vec, vacancy_id, top_n, top_k) -> list[dict]:
    return _rank(models, query_vec, models.student_index, models.student_ids,
                 vacancy_id, top_n, top_k, query_is_student=False)
