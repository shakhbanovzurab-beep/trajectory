"""initial schema: scraper.{articles, crawl_checkpoints, task_log, dedup_index}

Revision ID: 0001
Revises:
Create Date: 2026-05-19
"""

from __future__ import annotations

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None

SCHEMA = "scraper"


def upgrade() -> None:
    op.execute(f'CREATE SCHEMA IF NOT EXISTS "{SCHEMA}"')

    op.create_table(
        "articles",
        sa.Column("id", sa.BigInteger, primary_key=True, autoincrement=True),
        sa.Column("slug", sa.String(512), nullable=False, unique=True),
        sa.Column("article_url", sa.Text, nullable=False),
        sa.Column("pdf_url", sa.Text),
        sa.Column("title", sa.Text),
        sa.Column("authors", postgresql.JSONB),
        sa.Column("abstract", sa.Text),
        sa.Column("keywords", postgresql.JSONB),
        sa.Column("journal", sa.Text),
        sa.Column("year", sa.Integer),
        sa.Column("issue", sa.String(64)),
        sa.Column("volume", sa.String(64)),
        sa.Column("issn", sa.String(32)),
        sa.Column("eissn", sa.String(32)),
        sa.Column("publisher", sa.Text),
        sa.Column("udc", sa.String(64)),
        sa.Column("doi", sa.String(255)),
        sa.Column("references", postgresql.JSONB),
        sa.Column("category", sa.String(128), nullable=False),
        sa.Column("tags", postgresql.JSONB),
        sa.Column("is_vak", sa.Boolean, nullable=False, server_default=sa.false()),
        sa.Column("s3_pdf_key", sa.Text),
        sa.Column("s3_fulltext_key", sa.Text),
        sa.Column("s3_metadata_key", sa.Text),
        sa.Column("content_hash", sa.String(64)),
        sa.Column("status", sa.String(32), nullable=False, server_default="pending"),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        schema=SCHEMA,
    )
    op.create_index("ix_articles_status", "articles", ["status"], schema=SCHEMA)
    op.create_index("ix_articles_category", "articles", ["category"], schema=SCHEMA)
    op.create_index("ix_articles_year", "articles", ["year"], schema=SCHEMA)

    op.create_table(
        "crawl_checkpoints",
        sa.Column("category", sa.String(128), primary_key=True),
        sa.Column("last_page", sa.Integer, nullable=False, server_default="0"),
        sa.Column("total_pages", sa.Integer),
        sa.Column("discovered_cnt", sa.Integer, nullable=False, server_default="0"),
        sa.Column("completed_cnt", sa.Integer, nullable=False, server_default="0"),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        schema=SCHEMA,
    )

    op.create_table(
        "task_log",
        sa.Column("task_id", postgresql.UUID(as_uuid=True), primary_key=True),
        sa.Column("kind", sa.String(64), nullable=False),
        sa.Column("dedup_key", sa.String(512), nullable=False),
        sa.Column("url", sa.Text, nullable=False),
        sa.Column("status", sa.String(32), nullable=False, server_default="queued"),
        sa.Column("attempt", sa.Integer, nullable=False, server_default="0"),
        sa.Column("error", sa.Text),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        schema=SCHEMA,
    )
    op.create_index("ix_task_log_status", "task_log", ["status"], schema=SCHEMA)
    op.create_index("ix_task_log_kind_status", "task_log", ["kind", "status"], schema=SCHEMA)

    op.create_table(
        "dedup_index",
        sa.Column("dedup_key", sa.String(512), primary_key=True),
        sa.Column("kind", sa.String(64), primary_key=True),
        sa.Column("content_hash", sa.String(64)),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now()),
        schema=SCHEMA,
    )


def downgrade() -> None:
    op.drop_table("dedup_index", schema=SCHEMA)
    op.drop_index("ix_task_log_kind_status", table_name="task_log", schema=SCHEMA)
    op.drop_index("ix_task_log_status", table_name="task_log", schema=SCHEMA)
    op.drop_table("task_log", schema=SCHEMA)
    op.drop_table("crawl_checkpoints", schema=SCHEMA)
    op.drop_index("ix_articles_year", table_name="articles", schema=SCHEMA)
    op.drop_index("ix_articles_category", table_name="articles", schema=SCHEMA)
    op.drop_index("ix_articles_status", table_name="articles", schema=SCHEMA)
    op.drop_table("articles", schema=SCHEMA)
    op.execute(f'DROP SCHEMA IF EXISTS "{SCHEMA}" CASCADE')
