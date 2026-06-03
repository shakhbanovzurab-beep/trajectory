"""Two-tower retrieval model (Stage 3a).

Both towers are **content/feature-based**: they consume the structured onboarding
features plus a pre-computed e5 text vector, so a brand-new student or vacancy
gets a real embedding from day one (native cold-start). An optional learned ID
embedding adds a collaborative signal that is zero (``padding_idx``) for unseen
entities, so it degrades gracefully.

The same two towers serve both directions:
  * student → vacancy : query the vacancy index with the student vector,
  * employer → student : query the student index with the vacancy vector.
"""

from __future__ import annotations

import torch
from torch import nn


class Tower(nn.Module):
    """MLP encoder: concat(structured, text) → L2-normalized embedding."""

    def __init__(self, feat_dim: int, text_dim: int, embed_dim: int, hidden: int = 256):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(feat_dim + text_dim, hidden),
            nn.LayerNorm(hidden),
            nn.ReLU(),
            nn.Dropout(0.1),
            nn.Linear(hidden, embed_dim),
        )

    def forward(self, feat: torch.Tensor, text: torch.Tensor) -> torch.Tensor:
        x = torch.cat([feat, text], dim=-1)
        return torch.nn.functional.normalize(self.net(x), dim=-1)


class TwoTowerModel(nn.Module):
    """Student and vacancy towers with optional collaborative ID embeddings."""

    def __init__(
        self,
        student_feat_dim: int,
        vacancy_feat_dim: int,
        text_dim: int,
        embed_dim: int = 128,
        n_students: int = 0,
        n_vacancies: int = 0,
    ):
        super().__init__()
        self.embed_dim = embed_dim
        self.student_tower = Tower(student_feat_dim, text_dim, embed_dim)
        self.vacancy_tower = Tower(vacancy_feat_dim, text_dim, embed_dim)
        # index 0 == unknown/cold (padding) → contributes a zero vector.
        self.student_id_emb = nn.Embedding(n_students + 1, embed_dim, padding_idx=0)
        self.vacancy_id_emb = nn.Embedding(n_vacancies + 1, embed_dim, padding_idx=0)

    def _combine(self, content: torch.Tensor, id_vec: torch.Tensor) -> torch.Tensor:
        return torch.nn.functional.normalize(content + id_vec, dim=-1)

    def encode_student(self, feat, text, ids: torch.Tensor | None = None) -> torch.Tensor:
        content = self.student_tower(feat, text)
        if ids is None:
            return content
        return self._combine(content, self.student_id_emb(ids))

    def encode_vacancy(self, feat, text, ids: torch.Tensor | None = None) -> torch.Tensor:
        content = self.vacancy_tower(feat, text)
        if ids is None:
            return content
        return self._combine(content, self.vacancy_id_emb(ids))


def sampled_softmax_loss(
    student_emb: torch.Tensor,
    vacancy_emb: torch.Tensor,
    temperature: float = 0.07,
    log_q: torch.Tensor | None = None,
) -> torch.Tensor:
    """In-batch sampled softmax with optional logQ popularity correction.

    Row ``i`` of each tensor is a positive (student_i, vacancy_i) pair; every
    other vacancy in the batch is an implicit negative.
    """
    logits = student_emb @ vacancy_emb.t() / temperature
    if log_q is not None:
        logits = logits - log_q.unsqueeze(0)
    targets = torch.arange(student_emb.size(0), device=student_emb.device)
    return torch.nn.functional.cross_entropy(logits, targets)
