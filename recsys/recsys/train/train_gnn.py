"""Stage 3b — train the heterogeneous GNN ranker (BPR) and export node embeddings.

Run:  ``python -m recsys.train.train_gnn``

Consumes the active two-tower artifacts (node warm-start), trains the GNN ranker
pairwise on outcome/interaction labels, and writes gnn.pt + gnn_nodes.npz.
"""

from __future__ import annotations

import logging

import numpy as np
import torch

from recsys import artifacts
from recsys import device as dev
from recsys.config import settings
from recsys.labels import pair_labels
from recsys.models.gnn_ranker import GNNRanker, bpr_loss
from recsys.train import dataset as ds
from recsys.train import graph_builder as gb
from recsys.train.eval import ndcg_at_k

logger = logging.getLogger(__name__)
_POS_LABEL = 0.4


def _positives(bundle: gb.GraphBundle) -> dict[str, set]:
    pos = pair_labels(ds.load_records("outcomes"))
    by_student: dict[str, set] = {}
    for (sid, vid), label in pos.items():
        if label >= _POS_LABEL and sid in bundle.s_ix and vid in bundle.v_ix:
            by_student.setdefault(sid, set()).add(vid)
    for row in bundle.interactions:
        if row["action"] in {"apply", "favorite"} and row["student_id"] in bundle.s_ix:
            by_student.setdefault(row["student_id"], set()).add(row["vacancy_id"])
    return by_student


def _triples(rng, by_student, bundle, n: int, device) -> tuple:
    """Sample (student_row, pos_vacancy_row, neg_vacancy_row) BPR triples."""
    students = [s for s in by_student if by_student[s]]
    n_vac = len(bundle.v_ix)
    s_rows, p_rows, neg_rows = [], [], []
    for _ in range(n):
        sid = students[int(rng.integers(len(students)))]
        positives = by_student[sid]
        pos_vid = list(positives)[int(rng.integers(len(positives)))]
        neg_row = int(rng.integers(n_vac))
        if bundle.v_ids[neg_row] in positives:
            continue
        s_rows.append(bundle.s_ix[sid])
        p_rows.append(bundle.v_ix[pos_vid])
        neg_rows.append(neg_row)
    return (
        torch.tensor(s_rows, device=device),
        torch.tensor(p_rows, device=device),
        torch.tensor(neg_rows, device=device),
    )


def _x_dict(data):
    return {nt: data[nt].x for nt in data.node_types}


def _train(model, data, by_student, bundle, device) -> float:
    opt = torch.optim.Adam(model.parameters(), lr=settings.gnn_lr, weight_decay=1e-5)
    rng = np.random.default_rng(settings.seed)
    x_dict, ei = _x_dict(data), data.edge_index_dict
    last = 0.0
    for epoch in range(settings.gnn_epochs):
        epoch_loss = 0.0
        for _ in range(settings.gnn_steps):
            s_rows, p_rows, n_rows = _triples(rng, by_student, bundle, settings.gnn_batch, device)
            emb = model.node_embeddings(x_dict, ei)
            loss = bpr_loss(model.score(emb, s_rows, p_rows), model.score(emb, s_rows, n_rows))
            opt.zero_grad()
            loss.backward()
            opt.step()
            epoch_loss += float(loss)
        last = epoch_loss
        if epoch % 5 == 0 or epoch == settings.gnn_epochs - 1:
            logger.info("gnn epoch %d loss=%.4f", epoch, epoch_loss)
    return last


@torch.no_grad()
def _eval_ranking(model, data, bundle, by_student, device) -> dict:
    """Rank each student's shown items; report NDCG@10, MRR and HitRate@10."""
    emb = model.node_embeddings(_x_dict(data), data.edge_index_dict)
    seen = _candidate_labels(bundle, by_student)
    ndcgs, rr, hits = [], [], []
    for sid, items in seen.items():
        s_row = torch.tensor([bundle.s_ix[sid]] * len(items), device=device)
        v_rows = torch.tensor([bundle.v_ix[v] for v, _ in items], device=device)
        order = np.argsort(-model.score(emb, s_row, v_rows).cpu().numpy())
        labels = [items[i][1] for i in order]
        ndcgs.append(ndcg_at_k(labels, k=10))
        rr.append(_reciprocal_rank(labels))
        hits.append(1.0 if any(labels[:10]) else 0.0)
    if not ndcgs:
        return {"ndcg_at_10": 0.0, "mrr": 0.0, "hit_at_10": 0.0}
    return {
        "ndcg_at_10": round(float(np.mean(ndcgs)), 4),
        "mrr": round(float(np.mean(rr)), 4),
        "hit_at_10": round(float(np.mean(hits)), 4),
    }


def _reciprocal_rank(labels: list[float]) -> float:
    for rank, label in enumerate(labels, start=1):
        if label > 0:
            return 1.0 / rank
    return 0.0


def _candidate_labels(bundle, by_student) -> dict[str, list]:
    """Per student: candidate (vacancy, label) lists from seen interactions."""
    out: dict[str, list] = {}
    for row in bundle.interactions:
        sid, vid = row["student_id"], row["vacancy_id"]
        if sid not in bundle.s_ix or vid not in bundle.v_ix:
            continue
        label = 1.0 if vid in by_student.get(sid, set()) else 0.0
        out.setdefault(sid, []).append((vid, label))
    return {s: items for s, items in out.items() if len(items) >= 5 and any(lbl for _, lbl in items)}


@torch.no_grad()
def _export(version, model, data, metrics) -> None:
    emb = model.node_embeddings(_x_dict(data), data.edge_index_dict)
    vdir = artifacts.version_dir(version)
    torch.save({"state_dict": model.state_dict()}, vdir / "gnn.pt")
    np.savez(
        vdir / "gnn_nodes.npz",
        student=emb["student"].cpu().numpy(),
        vacancy=emb["vacancy"].cpu().numpy(),
    )
    manifest = artifacts.read_manifest(version)
    manifest["gnn"] = metrics
    artifacts.write_manifest(version, manifest)


def run() -> dict:
    """Train the GNN ranker against the active two-tower version."""
    version = artifacts.active_version()
    if version is None:
        raise RuntimeError("no active two-tower model — run train_two_tower first")
    device = dev.resolve()
    bundle = gb.build(version)
    bundle.data = bundle.data.to(device)
    by_student = _positives(bundle)
    model = GNNRanker(_in_dims(bundle.data), gb.edge_types(bundle.data), dim=settings.embed_dim).to(device)

    model.train()
    loss = _train(model, bundle.data, by_student, bundle, device)
    model.eval()
    metrics = _eval_ranking(model, bundle.data, bundle, by_student, device)
    _export(version, model, bundle.data, metrics)
    out = {**metrics, "final_loss": round(loss, 4), "version": version}
    logger.info("gnn[%s] trained: %s", device, out)
    return out


def _in_dims(data) -> dict[str, int]:
    return {nt: data[nt].x.shape[1] for nt in data.node_types}


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    print("gnn metrics:", run())


if __name__ == "__main__":
    main()
