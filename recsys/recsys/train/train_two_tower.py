"""Stage 3a — train the two-tower retrieval model and export the faiss indexes.

Run:  ``python -m recsys.train.train_two_tower``

Training uses a large **shared candidate pool** per step (the batch's positives
∪ mined skip/hide hard negatives ∪ uniform random negatives) with a
logQ-corrected sampled softmax — far stronger than in-batch negatives alone,
which is what lifts Recall@K / MRR. Auto-uses CUDA when available.

Exports (into a fresh version dir, then flips ACTIVE if it beats the baseline):
two_tower.pt, vacancy.faiss, student.faiss, embeddings, id maps, manifest.
"""

from __future__ import annotations

import logging

import numpy as np
import torch
import torch.nn.functional as F

from recsys import artifacts
from recsys import device as dev
from recsys.config import settings
from recsys.models.two_tower import TwoTowerModel
from recsys.serving import retrieval
from recsys.train import dataset as ds
from recsys.train.eval import recall_at_k

logger = logging.getLogger(__name__)


class _Data:
    """Holds matrices and id maps for one training run."""

    def __init__(self) -> None:
        self.students = ds.load_records("students")
        self.vacancies = ds.load_records("vacancies")
        self.interactions = ds.load_records("interactions")
        self.s_feat, self.s_text, self.s_ids = ds.build_matrices(self.students, is_student=True)
        self.v_feat, self.v_text, self.v_ids = ds.build_matrices(self.vacancies, is_student=False)
        self.s_ix = ds.index_of(self.s_ids)
        self.v_ix = ds.index_of(self.v_ids)


class _Bank:
    """Feature/text tensors resident on the training device."""

    def __init__(self, data: _Data, device: torch.device) -> None:
        self.device = device
        self.sf = _t(data.s_feat, device)
        self.st = _t(data.s_text, device)
        self.vf = _t(data.v_feat, device)
        self.vt = _t(data.v_text, device)

    def students(self, model, rows: torch.Tensor) -> torch.Tensor:
        return model.encode_student(self.sf[rows], self.st[rows], rows + 1)

    def vacancies(self, model, rows: torch.Tensor) -> torch.Tensor:
        return model.encode_vacancy(self.vf[rows], self.vt[rows], rows + 1)


def _t(arr: np.ndarray, device: torch.device) -> torch.Tensor:
    return torch.from_numpy(np.ascontiguousarray(arr, dtype=np.float32)).to(device)


def _log_q(pairs, n_vac: int, v_ix: dict, device: torch.device) -> torch.Tensor:
    counts = np.ones(n_vac, dtype=np.float32)
    for _, vid in pairs:
        counts[v_ix[vid]] += 1.0
    return torch.from_numpy(np.log(counts / counts.sum())).to(device)


def _hard_pool(data: _Data) -> np.ndarray:
    """Vacancy rows that were shown but rejected (skip/hide) — true hard negatives."""
    rows = {
        data.v_ix[r["vacancy_id"]]
        for r in data.interactions
        if r["action"] in {"skip", "hide"} and r["vacancy_id"] in data.v_ix
    }
    return np.array(sorted(rows), dtype=np.int64)


def _candidates(pos_rows: np.ndarray, hard_pool: np.ndarray, n_vac: int, rng) -> tuple:
    """Build the shared candidate pool for one step and the per-positive targets."""
    parts = [pos_rows, rng.integers(0, n_vac, size=settings.tt_rand_neg)]
    if hard_pool.size:
        k = min(hard_pool.size, settings.tt_hard_neg)
        parts.append(rng.choice(hard_pool, size=k, replace=False))
    cand = np.unique(np.concatenate(parts))
    row_to_ci = {row: i for i, row in enumerate(cand)}
    target = np.array([row_to_ci[r] for r in pos_rows], dtype=np.int64)
    return cand, target


def _train(model, data, bank, train_pairs, hard_pool, log_q) -> float:
    opt = torch.optim.Adam(model.parameters(), lr=settings.tt_lr, weight_decay=1e-5)
    rng = np.random.default_rng(settings.seed)
    s_all = np.array([data.s_ix[s] for s, _ in train_pairs])
    v_all = np.array([data.v_ix[v] for _, v in train_pairs])
    n_vac, dvc = len(data.v_ids), bank.device
    last = 0.0
    for epoch in range(settings.tt_epochs):
        order = rng.permutation(len(train_pairs))
        epoch_loss = 0.0
        for start in range(0, len(order), settings.tt_batch):
            idx = order[start:start + settings.tt_batch]
            cand, target = _candidates(v_all[idx], hard_pool, n_vac, rng)
            s_emb = bank.students(model, torch.as_tensor(s_all[idx], device=dvc))
            c_emb = bank.vacancies(model, torch.as_tensor(cand, device=dvc))
            logits = s_emb @ c_emb.t() / settings.tt_temperature
            logits = logits - log_q[torch.as_tensor(cand, device=dvc)].unsqueeze(0)
            loss = F.cross_entropy(logits, torch.as_tensor(target, device=dvc))
            opt.zero_grad()
            loss.backward()
            opt.step()
            epoch_loss += float(loss)
        last = epoch_loss
        if epoch % 5 == 0 or epoch == settings.tt_epochs - 1:
            logger.info("two-tower epoch %d loss=%.4f", epoch, epoch_loss)
    return last


@torch.no_grad()
def _embed_all(model, feat, text, *, is_student: bool) -> np.ndarray:
    rows = torch.arange(feat.shape[0])
    encoder = model.encode_student if is_student else model.encode_vacancy
    emb = encoder(_t(feat, torch.device("cpu")), _t(text, torch.device("cpu")), rows + 1)
    return emb.cpu().numpy().astype(np.float32)


def _export(version, model, data, item_emb, student_emb, metrics) -> None:
    vdir = artifacts.version_dir(version)
    vdir.mkdir(parents=True, exist_ok=True)
    torch.save({
        "state_dict": model.state_dict(),
        "config": {
            "student_feat_dim": data.s_feat.shape[1],
            "vacancy_feat_dim": data.v_feat.shape[1],
            "text_dim": data.s_text.shape[1],
            "embed_dim": settings.embed_dim,
            "n_students": len(data.s_ids),
            "n_vacancies": len(data.v_ids),
        },
    }, vdir / "two_tower.pt")
    retrieval.save_index(retrieval.build_index(item_emb), vdir / "vacancy.faiss")
    retrieval.save_index(retrieval.build_index(student_emb), vdir / "student.faiss")
    np.save(vdir / "item_emb.npy", item_emb)
    np.save(vdir / "student_emb.npy", student_emb)
    artifacts.write_json(version, "vacancy_ids.json", data.v_ids)
    artifacts.write_json(version, "student_ids.json", data.s_ids)
    artifacts.write_manifest(version, {"two_tower": metrics})


def run() -> dict:
    """Full retrieval training cycle. Returns metrics."""
    device = dev.resolve()
    data = _Data()
    pairs = ds.positive_pairs(data.interactions)
    train_pairs, val_pairs = ds.split_by_student(pairs, val_frac=0.15, seed=settings.seed)
    logger.info("two-tower[%s]: %d positives (train=%d val=%d)", device, len(pairs), len(train_pairs), len(val_pairs))

    model = TwoTowerModel(
        data.s_feat.shape[1], data.v_feat.shape[1], data.s_text.shape[1],
        embed_dim=settings.embed_dim, n_students=len(data.s_ids), n_vacancies=len(data.v_ids),
    ).to(device)
    bank = _Bank(data, device)
    log_q = _log_q(train_pairs, len(data.v_ids), data.v_ix, device)
    model.train()
    final_loss = _train(model, data, bank, train_pairs, _hard_pool(data), log_q)

    model.to("cpu").eval()
    item_emb = _embed_all(model, data.v_feat, data.v_text, is_student=False)
    student_emb = _embed_all(model, data.s_feat, data.s_text, is_student=True)
    metrics = recall_at_k(model, data, val_pairs, ds.all_positive_pairs(data.interactions), item_emb)
    metrics["final_loss"] = round(final_loss, 4)

    version = artifacts.next_version()
    _export(version, model, data, item_emb, student_emb, metrics)
    metrics["activated"] = _maybe_activate(version, metrics)
    metrics["version"] = version
    logger.info("two-tower v%d exported (activated=%s): %s", version, metrics["activated"], metrics)
    return metrics


def _maybe_activate(version: int, metrics: dict) -> bool:
    """Promote only if it beats the current active model's Recall@50."""
    prev = artifacts.active_version()
    if prev is None:
        artifacts.set_active(version)
        return True
    prev_recall = artifacts.read_manifest(prev).get("two_tower", {}).get("recall_at_50", 0.0)
    if metrics["recall_at_50"] >= prev_recall:
        artifacts.set_active(version)
        return True
    return False


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    print("two-tower metrics:", run())


if __name__ == "__main__":
    main()
