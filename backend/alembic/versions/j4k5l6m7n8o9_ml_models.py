"""Phase 3 M06 — ML model registry

Tables: ml_models, ml_training_runs
"""

from __future__ import annotations

from alembic import op


revision = "j4k5l6m7n8o9"
down_revision = "i3j4k5l6m7n8"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE IF NOT EXISTS ml_models (
            id SERIAL PRIMARY KEY,
            name VARCHAR(50) NOT NULL,
            version INT NOT NULL DEFAULT 1,
            algorithm VARCHAR(20) NOT NULL DEFAULT 'catboost',
            feature_schema_version INT NOT NULL DEFAULT 1,
            metrics JSONB NOT NULL DEFAULT '{}',
            path TEXT NOT NULL,
            is_active BOOLEAN NOT NULL DEFAULT FALSE,
            trained_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            UNIQUE(name, version)
        )
    """)
    op.execute("CREATE INDEX IF NOT EXISTS ix_ml_models_name_active ON ml_models(name, is_active)")

    op.execute("""
        CREATE TABLE IF NOT EXISTS ml_training_runs (
            id SERIAL PRIMARY KEY,
            model_id INT REFERENCES ml_models(id) ON DELETE SET NULL,
            started_at TIMESTAMPTZ NOT NULL DEFAULT now(),
            finished_at TIMESTAMPTZ,
            status VARCHAR(20) NOT NULL DEFAULT 'running',
            error TEXT,
            data_window_days INT,
            n_examples INT
        )
    """)
    op.execute("CREATE INDEX IF NOT EXISTS ix_ml_runs_model ON ml_training_runs(model_id)")


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS ml_training_runs CASCADE")
    op.execute("DROP TABLE IF EXISTS ml_models CASCADE")
