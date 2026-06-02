"""Versioned model-artifact layout shared by training and serving.

Each training run writes a new ``v{n}/`` directory and, on success, flips the
``ACTIVE`` pointer. Serving reads ``ACTIVE`` and hot-reloads on change.

Layout per version::

    v{n}/
      manifest.json        dims, metrics, component versions
      two_tower.pt         model state_dict + config
      vacancy.faiss        item ANN index (student → vacancy)
      student.faiss        candidate ANN index (vacancy → student)
      vacancy_ids.json     faiss row → vacancy_id
      student_ids.json     faiss row → student_id
      gnn.pt               GNN ranker state_dict + config (optional)
      gnn_nodes.npz        precomputed node embeddings + id maps (optional)
"""

from __future__ import annotations

import json
from pathlib import Path

from recsys.config import settings

_ACTIVE = "ACTIVE"


def version_dir(version: int) -> Path:
    return settings.model_dir / f"v{version}"


def next_version() -> int:
    settings.model_dir.mkdir(parents=True, exist_ok=True)
    existing = [
        int(p.name[1:]) for p in settings.model_dir.glob("v*")
        if p.is_dir() and p.name[1:].isdigit()
    ]
    return (max(existing) + 1) if existing else 1


def active_version() -> int | None:
    pointer = settings.model_dir / _ACTIVE
    if not pointer.exists():
        return None
    text = pointer.read_text().strip()
    return int(text) if text.isdigit() else None


def set_active(version: int) -> None:
    (settings.model_dir / _ACTIVE).write_text(str(version))


def write_manifest(version: int, manifest: dict) -> None:
    path = version_dir(version) / "manifest.json"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(json.dumps(manifest, ensure_ascii=False, indent=2))


def read_manifest(version: int) -> dict:
    return json.loads((version_dir(version) / "manifest.json").read_text())


def write_json(version: int, name: str, data) -> None:
    (version_dir(version) / name).write_text(json.dumps(data, ensure_ascii=False))


def read_json(version: int, name: str):
    return json.loads((version_dir(version) / name).read_text())
