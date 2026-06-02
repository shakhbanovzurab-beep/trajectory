# Trajectory recsys — two-stage neural recommender

Two-sided construction-domain recommender for the Trajectory platform:

- **students → vacancies/internships** (personalized feed)
- **employers → students** (ranked candidate shortlist)

Served from this standalone microservice so the heavy ML stack (`torch`,
`torch-geometric`, `faiss`) stays out of the 1 GB API backend. The backend calls
it over HTTP and falls back to its legacy content path if this service is down.

## Architecture

| Stage | What | Code |
|---|---|---|
| Retrieval | Two-tower (content + optional collaborative ID), faiss ANN | `models/two_tower.py`, `train/train_two_tower.py`, `serving/retrieval.py` |
| Ranking | Heterogeneous GNN (student–vacancy–company–tool) re-ranks the candidate set | `models/gnn_ranker.py`, `train/train_gnn.py`, `train/graph_builder.py` |
| Cold-start | Content scorer fallback (native via feature-based towers) | `models/cold_start.py`, `scoring.py` |
| Serving | FastAPI: recommend / embed / feedback / health / metrics | `serving/app.py`, `serving/ranking.py`, `serving/registry.py` |

Both towers are **feature-based**, so a brand-new student or vacancy gets a real
embedding from onboarding alone (cold-start is the default, not a special case).

## Commands

```bash
# Stage 2 — generate the synthetic construction dataset (parquet)
python -m recsys.data.synth_generator

# Stage 3 — train retrieval, then ranking (warm-started from the towers)
python -m recsys.train.train_two_tower
python -m recsys.train.train_gnn

# Stage 4 — export real platform data, then retrain end-to-end
RECSYS_DATABASE_URL=postgresql://… python -m recsys.etl.export_from_db
python -m recsys.train.retrain

# Serve
uvicorn recsys.serving.app:app --host 0.0.0.0 --port 8500
```

## Scaling up / GPU training

Training auto-detects CUDA (`RECSYS_DEVICE=auto|cpu|cuda`). To train the large
(×10) dataset on a GPU host:

```bash
export RECSYS_SYNTH_STUDENTS=100000 RECSYS_SYNTH_VACANCIES=50000 RECSYS_SYNTH_COMPANIES=20000
export RECSYS_DEVICE=cuda RECSYS_TT_EPOCHS=60 RECSYS_TT_BATCH=4096 \
       RECSYS_TT_HARD_NEG=4096 RECSYS_TT_RAND_NEG=4096 RECSYS_GNN_EPOCHS=40
python -m recsys.data.synth_generator
python -m recsys.train.train_two_tower && python -m recsys.train.train_gnn
```

Key knobs (`recsys/config.py`): `tt_epochs`, `tt_batch`, `tt_hard_neg`,
`tt_rand_neg`, `tt_temperature`, `tt_lr` (retrieval) and `gnn_epochs`,
`gnn_steps`, `gnn_batch`, `gnn_lr` (ranking). Retrieval quality (Recall@K / MRR)
is driven mainly by the candidate-pool size = batch positives + `tt_hard_neg`
(mined skip/hide) + `tt_rand_neg`; bigger pools → better recall (GPU handles it).

Configuration is via `RECSYS_*` env vars. Model artifacts are versioned under
`RECSYS_MODEL_DIR` with an `ACTIVE` pointer; the server hot-reloads when a newer
version is promoted by the activation gate (new model must beat current Recall@50).
