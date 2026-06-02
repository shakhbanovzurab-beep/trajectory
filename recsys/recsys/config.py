"""Runtime configuration for the recsys service.

All paths default to the in-container locations from the Dockerfile but can be
overridden via environment variables for local runs and CI.
"""

from __future__ import annotations

from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_prefix="RECSYS_", env_file=".env", extra="ignore")

    # Storage
    data_dir: Path = Path("/var/lib/recsys/data")
    model_dir: Path = Path("/var/lib/recsys/models")

    # Embedding / model dims
    embed_dim: int = 128
    text_dim: int = 384  # multilingual-e5-small, supplied by the backend at embed time

    # Retrieval / ranking
    retrieval_topn: int = 200
    serve_topk: int = 50
    min_feature_coverage: float = 0.15  # below this a query is treated as cold-start

    # Nearline / cache
    redis_url: str = "redis://redis:6379/3"
    rec_cache_ttl: int = 300  # 5 min, mirrors the backend recommendation cache

    # Training — compute
    seed: int = 1337
    device: str = "auto"  # auto | cpu | cuda

    # Synthetic data scale (bump ×10 for a large run, e.g. RECSYS_SYNTH_STUDENTS=100000)
    synth_students: int = 10_000
    synth_companies: int = 2_000
    synth_vacancies: int = 5_000
    synth_avg_events_per_student: int = 150

    # Two-tower retrieval hyperparameters
    tt_epochs: int = 40
    tt_batch: int = 1024
    tt_hard_neg: int = 1024     # mined skip/hide negatives per step
    tt_rand_neg: int = 1024     # uniformly sampled negatives per step
    tt_lr: float = 1e-3
    tt_temperature: float = 0.05

    # GNN ranker hyperparameters
    gnn_epochs: int = 25
    gnn_steps: int = 40
    gnn_batch: int = 4096
    gnn_lr: float = 5e-3

    # Database (for the real-data ETL exporter)
    database_url: str = ""

    # Guards the /v1/admin/retrain endpoint (scheduled trigger from the backend).
    admin_token: str = ""

    @property
    def parquet_dir(self) -> Path:
        return self.data_dir

    def artifact_dir(self, version: int) -> Path:
        return self.model_dir / f"v{version}"


settings = Settings()
