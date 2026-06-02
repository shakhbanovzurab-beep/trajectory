"""Offline evaluation: retrieval Recall@K / MRR (+ cold-start segment & baseline)
and a reusable NDCG helper for the ranker.
"""

from __future__ import annotations

import math

import numpy as np
import torch

from recsys import scoring
from recsys.features.encoders import feature_coverage

_KS = (20, 50)
_BASELINE_SAMPLE = 200


def _group(pairs) -> dict[str, set]:
    out: dict[str, set] = {}
    for s, v in pairs:
        out.setdefault(s, set()).add(v)
    return out


@torch.no_grad()
def _student_vectors(model, data, student_ids: list[str]) -> np.ndarray:
    rows = np.array([data.s_ix[s] for s in student_ids])
    feat = torch.from_numpy(np.ascontiguousarray(data.s_feat[rows]))
    text = torch.from_numpy(np.ascontiguousarray(data.s_text[rows]))
    emb = model.encode_student(feat, text, torch.from_numpy(rows + 1))
    return emb.cpu().numpy().astype(np.float32)


def _ranked_rows(scores: np.ndarray, exclude: set, v_ix: dict, top: int) -> list[int]:
    for vid in exclude:
        j = v_ix.get(vid)
        if j is not None:
            scores[j] = -1e9
    return list(np.argsort(-scores)[:top])


def _hits(model, data, val_by_student, train_pos, item_emb) -> dict:
    students = list(val_by_student.keys())
    svecs = _student_vectors(model, data, students)
    sims = svecs @ item_emb.T
    recall = {k: 0.0 for k in _KS}
    mrr = 0.0
    for i, sid in enumerate(students):
        positives = val_by_student[sid]
        seen = train_pos.get(sid, set()) - positives  # exclude only non-target seen items
        ranked = _ranked_rows(sims[i].copy(), seen, data.v_ix, max(_KS))
        ranked_ids = [data.v_ids[r] for r in ranked]
        mrr += _reciprocal_rank(ranked_ids, positives)
        for k in _KS:
            hit = len(positives & set(ranked_ids[:k]))
            recall[k] += hit / len(positives)
    n = len(students)
    out = {f"recall_at_{k}": round(recall[k] / n, 4) for k in _KS}
    out["mrr"] = round(mrr / n, 4)
    return out


def _reciprocal_rank(ranked_ids: list[str], positives: set) -> float:
    for rank, vid in enumerate(ranked_ids, start=1):
        if vid in positives:
            return 1.0 / rank
    return 0.0


def _cold_segment(val_by_student, data) -> dict[str, set]:
    cold = {}
    for sid, pos in val_by_student.items():
        rec = data.students[data.s_ix[sid]]
        if feature_coverage(rec, is_student=True) < 0.12:
            cold[sid] = pos
    return cold


def _baseline_recall(data, val_by_student, train_pos, rng) -> float:
    students = list(val_by_student.keys())
    sample = rng.choice(students, size=min(_BASELINE_SAMPLE, len(students)), replace=False)
    total = 0.0
    for sid in sample:
        srec = data.students[data.s_ix[sid]]
        scored = [(scoring.affinity(srec, v), v["vacancy_id"]) for v in data.vacancies]
        scored.sort(reverse=True)
        positives = val_by_student[sid]
        exclude = train_pos.get(sid, set()) - positives
        top = [vid for _, vid in scored if vid not in exclude][:max(_KS)]
        total += len(positives & set(top)) / len(positives)
    return round(total / len(sample), 4)


def recall_at_k(model, data, val_pairs, train_pos_pairs, item_emb) -> dict:
    """Return retrieval metrics incl. cold-start segment and heuristic baseline."""
    val_by_student = _group(val_pairs)
    train_pos = _group(list(train_pos_pairs))
    metrics = _hits(model, data, val_by_student, train_pos, item_emb)
    cold = _cold_segment(val_by_student, data)
    if cold:
        metrics["cold_recall_at_50"] = _hits(model, data, cold, train_pos, item_emb)["recall_at_50"]
    rng = np.random.default_rng(0)
    metrics["baseline_recall_at_50"] = _baseline_recall(data, val_by_student, train_pos, rng)
    return metrics


def ndcg_at_k(ranked_labels: list[float], k: int = 10) -> float:
    """NDCG@k from a list of graded labels already in ranked order."""
    dcg = sum((2 ** rel - 1) / math.log2(i + 2) for i, rel in enumerate(ranked_labels[:k]))
    ideal = sorted(ranked_labels, reverse=True)
    idcg = sum((2 ** rel - 1) / math.log2(i + 2) for i, rel in enumerate(ideal[:k]))
    return dcg / idcg if idcg > 0 else 0.0
