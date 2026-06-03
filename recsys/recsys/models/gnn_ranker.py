"""Heterogeneous GNN ranker (Stage 3b).

Operates on the graph «student – vacancy – company – tool» with typed
behavioural edges (positive / negative). Node inputs are warm-started from the
two-tower content embeddings, tying the two stages together. The ranking head
scores a (student, vacancy) pair from their GNN node embeddings plus a cross
term, trained pairwise (BPR) on outcome labels.
"""

from __future__ import annotations

import torch
from torch import nn
from torch_geometric.nn import HeteroConv, SAGEConv

NODE_TYPES: tuple[str, ...] = ("student", "vacancy", "company", "tool")


class HeteroGNN(nn.Module):
    """Two-layer heterogeneous GraphSAGE producing per-node embeddings."""

    def __init__(self, in_dims: dict[str, int], edge_types: list, hidden: int = 128, out: int = 128):
        super().__init__()
        self.proj = nn.ModuleDict({nt: nn.Linear(in_dims[nt], hidden) for nt in in_dims})
        self.conv1 = self._layer(edge_types, hidden, hidden)
        self.conv2 = self._layer(edge_types, hidden, out)

    @staticmethod
    def _layer(edge_types: list, in_ch: int, out_ch: int) -> HeteroConv:
        convs = {et: SAGEConv((in_ch, in_ch), out_ch) for et in edge_types}
        return HeteroConv(convs, aggr="sum")

    def forward(self, x_dict: dict, edge_index_dict: dict) -> dict:
        h = {nt: torch.relu(self.proj[nt](x)) for nt, x in x_dict.items()}
        h = self.conv1(h, edge_index_dict)
        h = {nt: torch.relu(v) for nt, v in h.items()}
        h = self.conv2(h, edge_index_dict)
        return {nt: torch.nn.functional.normalize(v, dim=-1) for nt, v in h.items()}


class RankHead(nn.Module):
    """Score a (student, vacancy) pair from their node embeddings."""

    def __init__(self, dim: int, hidden: int = 128):
        super().__init__()
        self.net = nn.Sequential(
            nn.Linear(dim * 3, hidden),
            nn.ReLU(),
            nn.Dropout(0.1),
            nn.Linear(hidden, 1),
        )

    def forward(self, s_emb: torch.Tensor, v_emb: torch.Tensor) -> torch.Tensor:
        x = torch.cat([s_emb, v_emb, s_emb * v_emb], dim=-1)
        return self.net(x).squeeze(-1)


class GNNRanker(nn.Module):
    """Bundle of the hetero-GNN encoder and the pairwise ranking head."""

    def __init__(self, in_dims: dict[str, int], edge_types: list, dim: int = 128):
        super().__init__()
        self.gnn = HeteroGNN(in_dims, edge_types, hidden=dim, out=dim)
        self.head = RankHead(dim)

    def node_embeddings(self, x_dict: dict, edge_index_dict: dict) -> dict:
        return self.gnn(x_dict, edge_index_dict)

    def score(self, emb: dict, s_idx: torch.Tensor, v_idx: torch.Tensor) -> torch.Tensor:
        return self.head(emb["student"][s_idx], emb["vacancy"][v_idx])


def bpr_loss(pos_scores: torch.Tensor, neg_scores: torch.Tensor) -> torch.Tensor:
    """Bayesian Personalized Ranking: positive should outrank negative."""
    return -torch.nn.functional.logsigmoid(pos_scores - neg_scores).mean()
