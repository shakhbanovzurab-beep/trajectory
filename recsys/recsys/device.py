"""Resolve the torch device for training (auto-detects CUDA on a GPU host)."""

from __future__ import annotations

import torch

from recsys.config import settings


def resolve() -> torch.device:
    want = settings.device
    if want == "cuda" or (want == "auto" and torch.cuda.is_available()):
        return torch.device("cuda")
    return torch.device("cpu")
