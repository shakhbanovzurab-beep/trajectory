"""Load and hot-reload the active model artifacts for serving.

Holds the two-tower model (for live query encoding), both faiss indexes, and the
precomputed GNN node embeddings + ranking head. ``reload_if_changed`` lets the
server pick up a freshly trained version without a restart.
"""

from __future__ import annotations

import logging

import numpy as np
import torch

from recsys import artifacts
from recsys.models.gnn_ranker import RankHead
from recsys.models.two_tower import TwoTowerModel
from recsys.serving import retrieval

logger = logging.getLogger(__name__)


class ServingModels:
    """In-memory bundle of everything needed to answer a recommendation."""

    def __init__(self, version: int) -> None:
        self.version = version
        vdir = artifacts.version_dir(version)
        ckpt = torch.load(vdir / "two_tower.pt", map_location="cpu", weights_only=True)
        self.config = ckpt["config"]
        self.tower = self._build_tower(ckpt)
        self.vacancy_index = retrieval.load_index(vdir / "vacancy.faiss")
        self.student_index = retrieval.load_index(vdir / "student.faiss")
        self.vacancy_ids = artifacts.read_json(version, "vacancy_ids.json")
        self.student_ids = artifacts.read_json(version, "student_ids.json")
        self._v_row = {vid: i for i, vid in enumerate(self.vacancy_ids)}
        self._s_row = {sid: i for i, sid in enumerate(self.student_ids)}
        self.gnn = self._load_gnn(vdir)

    @staticmethod
    def _build_tower(ckpt: dict) -> TwoTowerModel:
        c = ckpt["config"]
        model = TwoTowerModel(
            c["student_feat_dim"], c["vacancy_feat_dim"], c["text_dim"],
            embed_dim=c["embed_dim"], n_students=c["n_students"], n_vacancies=c["n_vacancies"],
        )
        model.load_state_dict(ckpt["state_dict"])
        model.eval()
        return model

    def _load_gnn(self, vdir) -> dict | None:
        gnn_path = vdir / "gnn.pt"
        nodes_path = vdir / "gnn_nodes.npz"
        if not (gnn_path.exists() and nodes_path.exists()):
            return None
        nodes = np.load(nodes_path)
        head = RankHead(self.config["embed_dim"])
        state = torch.load(gnn_path, map_location="cpu", weights_only=True)["state_dict"]
        head.load_state_dict({k[len("head."):]: v for k, v in state.items() if k.startswith("head.")})
        head.eval()
        return {"student": nodes["student"], "vacancy": nodes["vacancy"], "head": head}

    @torch.no_grad()
    def encode(self, features: np.ndarray, text: np.ndarray, *, is_student: bool) -> np.ndarray:
        feat_t = torch.from_numpy(features.astype(np.float32)).unsqueeze(0)
        text_t = torch.from_numpy(text.astype(np.float32)).unsqueeze(0)
        encoder = self.tower.encode_student if is_student else self.tower.encode_vacancy
        return encoder(feat_t, text_t).squeeze(0).numpy().astype(np.float32)

    def vacancy_row(self, vid: str) -> int | None:
        return self._v_row.get(vid)

    def student_row(self, sid: str) -> int | None:
        return self._s_row.get(sid)

    def upsert(self, entity_id: str, vec: np.ndarray, *, is_student: bool) -> None:
        """Add/refresh a vector in the live faiss index (nearline freshness).

        New entities become retrievable immediately; ranking uses the retrieval
        score for them (cold GNN node) until the next full retrain rebuilds the
        graph. Deltas live in memory and are superseded by the retrain rebuild.
        """
        index = self.student_index if is_student else self.vacancy_index
        ids = self.student_ids if is_student else self.vacancy_ids
        rowmap = self._s_row if is_student else self._v_row
        index.add(np.ascontiguousarray(vec.reshape(1, -1), dtype=np.float32))
        rowmap[entity_id] = len(ids)
        ids.append(entity_id)


_STATE: dict[str, ServingModels | None] = {"models": None}


def current() -> ServingModels | None:
    return _STATE["models"]


def reload_if_changed() -> bool:
    """Load the active version if it differs from what's in memory. Returns True on (re)load."""
    version = artifacts.active_version()
    if version is None:
        return False
    loaded = _STATE["models"]
    if loaded is not None and loaded.version == version:
        return False
    _STATE["models"] = ServingModels(version)
    logger.info("recsys: loaded model version %d", version)
    return True
