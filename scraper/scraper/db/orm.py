"""ORM tables: articles, crawl_checkpoints, task_log, dedup_index."""

from __future__ import annotations

import uuid
from datetime import datetime

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    DateTime,
    Index,
    Integer,
    String,
    Text,
    func,
)
from sqlalchemy.dialects.postgresql import JSONB, UUID
from sqlalchemy.orm import Mapped, mapped_column

from scraper.db.engine import Base

SCHEMA = "scraper"


class ArticleRow(Base):
    """One scientific article and its pipeline status."""

    __tablename__ = "articles"
    __table_args__ = (
        Index("ix_articles_status", "status"),
        Index("ix_articles_category", "category"),
        Index("ix_articles_year", "year"),
        {"schema": SCHEMA},
    )

    id: Mapped[int] = mapped_column(BigInteger, primary_key=True, autoincrement=True)
    slug: Mapped[str] = mapped_column(String(512), unique=True, nullable=False)
    article_url: Mapped[str] = mapped_column(Text, nullable=False)
    pdf_url: Mapped[str | None] = mapped_column(Text)

    title: Mapped[str | None] = mapped_column(Text)
    authors: Mapped[list | None] = mapped_column(JSONB().with_variant(JSON, "sqlite"))
    abstract: Mapped[str | None] = mapped_column(Text)
    keywords: Mapped[list | None] = mapped_column(JSONB().with_variant(JSON, "sqlite"))
    journal: Mapped[str | None] = mapped_column(Text)
    year: Mapped[int | None] = mapped_column(Integer)
    issue: Mapped[str | None] = mapped_column(String(64))
    volume: Mapped[str | None] = mapped_column(String(64))
    issn: Mapped[str | None] = mapped_column(String(32))
    eissn: Mapped[str | None] = mapped_column(String(32))
    publisher: Mapped[str | None] = mapped_column(Text)
    udc: Mapped[str | None] = mapped_column(String(64))
    doi: Mapped[str | None] = mapped_column(String(255))
    references: Mapped[list | None] = mapped_column(JSONB().with_variant(JSON, "sqlite"))

    category: Mapped[str] = mapped_column(String(128), nullable=False)
    tags: Mapped[list | None] = mapped_column(JSONB().with_variant(JSON, "sqlite"))
    is_vak: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)

    s3_pdf_key: Mapped[str | None] = mapped_column(Text)
    s3_fulltext_key: Mapped[str | None] = mapped_column(Text)
    s3_metadata_key: Mapped[str | None] = mapped_column(Text)
    content_hash: Mapped[str | None] = mapped_column(String(64))

    status: Mapped[str] = mapped_column(String(32), nullable=False, default="pending")
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class CheckpointRow(Base):
    """Discovery progress per category."""

    __tablename__ = "crawl_checkpoints"
    __table_args__ = ({"schema": SCHEMA},)

    category: Mapped[str] = mapped_column(String(128), primary_key=True)
    last_page: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_pages: Mapped[int | None] = mapped_column(Integer)
    discovered_cnt: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    completed_cnt: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class TaskLogRow(Base):
    """Durable reflection of every queued task — analytics + replay safety."""

    __tablename__ = "task_log"
    __table_args__ = (
        Index("ix_task_log_status", "status"),
        Index("ix_task_log_kind_status", "kind", "status"),
        {"schema": SCHEMA},
    )

    task_id: Mapped[uuid.UUID] = mapped_column(
        UUID(as_uuid=True).with_variant(String(36), "sqlite"), primary_key=True
    )
    kind: Mapped[str] = mapped_column(String(64), nullable=False)
    dedup_key: Mapped[str] = mapped_column(String(512), nullable=False)
    url: Mapped[str] = mapped_column(Text, nullable=False)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="queued")
    attempt: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    error: Mapped[str | None] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), onupdate=func.now()
    )


class DedupRow(Base):
    """Fast ``have we processed this`` lookups, shared across workers."""

    __tablename__ = "dedup_index"
    __table_args__ = ({"schema": SCHEMA},)

    dedup_key: Mapped[str] = mapped_column(String(512), primary_key=True)
    kind: Mapped[str] = mapped_column(String(64), primary_key=True)
    content_hash: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now())
