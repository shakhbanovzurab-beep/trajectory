"""Cloud provider config — singleton row for Timeweb/Yandex switcher."""

from __future__ import annotations

from alembic import op


revision = "p0q1r2s3t4u5"
down_revision = "o9p0q1r2s3t4"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.execute("""
        CREATE TABLE IF NOT EXISTS cloud_provider_config (
            id INTEGER PRIMARY KEY,
            storage_provider VARCHAR(16) NOT NULL DEFAULT 'timeweb',
            cache_provider VARCHAR(16) NOT NULL DEFAULT 'timeweb',
            db_provider VARCHAR(16) NOT NULL DEFAULT 'timeweb',
            yc_s3_endpoint VARCHAR(255),
            yc_s3_region VARCHAR(32),
            yc_s3_access_key_enc BYTEA,
            yc_s3_secret_key_enc BYTEA,
            yc_s3_main_bucket VARCHAR(63),
            yc_s3_portfolio_bucket VARCHAR(63),
            yc_s3_employer_bucket VARCHAR(63),
            yc_s3_public_url VARCHAR(255),
            yc_master_sa_id VARCHAR(64),
            yc_master_sa_key_enc BYTEA,
            yc_folder_id VARCHAR(64),
            yc_iam_endpoint VARCHAR(255),
            yc_valkey_url_enc BYTEA,
            yc_pg_host VARCHAR(255),
            yc_pg_port INTEGER,
            yc_pg_database VARCHAR(64),
            tw_redis_url_enc BYTEA,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
    """)
    op.execute(
        "INSERT INTO cloud_provider_config (id) VALUES (1) ON CONFLICT (id) DO NOTHING"
    )


def downgrade() -> None:
    op.execute("DROP TABLE IF EXISTS cloud_provider_config CASCADE")
