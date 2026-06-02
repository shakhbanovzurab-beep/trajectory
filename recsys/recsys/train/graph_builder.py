"""Build the heterogeneous graph «student – vacancy – company – tool».

Node features are warm-started from the two-tower content embeddings (students,
vacancies) so the GNN refines representations the retrieval stage already learned.
Tools are identified by a one-hot, companies by the mean of their vacancies.
"""

from __future__ import annotations

import numpy as np
import torch
from torch_geometric.data import HeteroData

from recsys import artifacts
from recsys import catalogues as cat
from recsys.train import dataset as ds

_POS_ACTIONS = {"apply", "favorite", "like"}
_NEG_ACTIONS = {"skip", "hide", "dislike"}
_TOOL_IX = {s: i for i, s in enumerate(cat.TOOL_SLUGS)}


class GraphBundle:
    """Container for the built graph plus the id maps needed for training/eval."""

    def __init__(self, data, s_ix, v_ix, students, vacancies, interactions) -> None:
        self.data = data
        self.s_ix = s_ix
        self.v_ix = v_ix
        self.v_ids = list(v_ix.keys())
        self.students = students
        self.vacancies = vacancies
        self.interactions = interactions


def _edge(pairs: list[tuple[int, int]]) -> torch.Tensor:
    if not pairs:
        return torch.zeros((2, 0), dtype=torch.long)
    return torch.tensor(pairs, dtype=torch.long).t().contiguous()


def _tool_edges(records, id_ix, key, extract) -> list[tuple[int, int]]:
    """Edges from an entity to the tools it uses/requires."""
    out: list[tuple[int, int]] = []
    for rec in records:
        node = id_ix[rec[key]]
        for slug in extract(rec):
            t = _TOOL_IX.get(slug)
            if t is not None:
                out.append((node, t))
    return out


def _behaviour_edges(interactions, s_ix, v_ix, actions) -> list[tuple[int, int]]:
    out: list[tuple[int, int]] = []
    for row in interactions:
        if row["action"] in actions and row["student_id"] in s_ix and row["vacancy_id"] in v_ix:
            out.append((s_ix[row["student_id"]], v_ix[row["vacancy_id"]]))
    return out


def _company_features(vacancies, v_ix, item_emb, company_ix) -> np.ndarray:
    dim = item_emb.shape[1]
    acc = np.zeros((len(company_ix), dim), dtype=np.float32)
    cnt = np.zeros(len(company_ix), dtype=np.float32)
    for rec in vacancies:
        c = company_ix.get(rec["company_id"])
        if c is not None:
            acc[c] += item_emb[v_ix[rec["vacancy_id"]]]
            cnt[c] += 1
    cnt[cnt == 0] = 1
    return acc / cnt[:, None]


def _add_node_features(data: HeteroData, student_emb, item_emb, vacancies, v_ix) -> dict:
    company_ids = sorted({r["company_id"] for r in vacancies})
    company_ix = {c: i for i, c in enumerate(company_ids)}
    data["student"].x = torch.from_numpy(student_emb)
    data["vacancy"].x = torch.from_numpy(item_emb)
    data["company"].x = torch.from_numpy(_company_features(vacancies, v_ix, item_emb, company_ix))
    data["tool"].x = torch.eye(len(_TOOL_IX), dtype=torch.float32)
    return company_ix


def _add_edges(data, bundle: GraphBundle, item_emb, company_ix) -> None:
    s_ix, v_ix = bundle.s_ix, bundle.v_ix
    uses = _tool_edges(bundle.students, s_ix, "student_id", lambda r: (r.get("tool_levels") or {}).keys())
    req = _tool_edges(bundle.vacancies, v_ix, "vacancy_id",
                      lambda r: [t["tool_slug"] for t in (r.get("required_tools") or [])])
    posted = [(v_ix[r["vacancy_id"]], company_ix[r["company_id"]]) for r in bundle.vacancies]
    pos = _behaviour_edges(bundle.interactions, s_ix, v_ix, _POS_ACTIONS)
    neg = _behaviour_edges(bundle.interactions, s_ix, v_ix, _NEG_ACTIONS)
    _assign(data, ("student", "uses", "tool"), uses)
    _assign(data, ("vacancy", "requires", "tool"), req)
    _assign(data, ("vacancy", "posted_by", "company"), posted)
    _assign(data, ("student", "pos", "vacancy"), pos)
    _assign(data, ("student", "neg", "vacancy"), neg)


def _assign(data, edge_type, pairs) -> None:
    src, rel, dst = edge_type
    data[edge_type].edge_index = _edge(pairs)
    rev = [(b, a) for a, b in pairs]
    data[(dst, f"rev_{rel}", src)].edge_index = _edge(rev)


def build(version: int) -> GraphBundle:
    """Build the graph for the given two-tower artifact version."""
    students = ds.load_records("students")
    vacancies = ds.load_records("vacancies")
    interactions = ds.load_records("interactions")
    s_ids = artifacts.read_json(version, "student_ids.json")
    v_ids = artifacts.read_json(version, "vacancy_ids.json")
    student_emb = np.load(artifacts.version_dir(version) / "student_emb.npy")
    item_emb = np.load(artifacts.version_dir(version) / "item_emb.npy")

    s_ix, v_ix = ds.index_of(s_ids), ds.index_of(v_ids)
    students = _reorder(students, "student_id", s_ids)
    vacancies = _reorder(vacancies, "vacancy_id", v_ids)

    data = HeteroData()
    bundle = GraphBundle(data, s_ix, v_ix, students, vacancies, interactions)
    company_ix = _add_node_features(data, student_emb, item_emb, vacancies, v_ix)
    _add_edges(data, bundle, item_emb, company_ix)
    return bundle


def _reorder(records: list[dict], key: str, order: list[str]) -> list[dict]:
    by_id = {r[key]: r for r in records}
    return [by_id[i] for i in order]


def edge_types(data: HeteroData) -> list:
    return list(data.edge_index_dict.keys())
