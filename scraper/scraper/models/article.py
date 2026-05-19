"""Article / metadata pydantic models. Leaf — no I/O imports."""

from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field

from scraper.enums import ArticleStatus


class AuthorRef(BaseModel):
    """One author as exposed by CyberLeninka's ``var authors = ...`` JS payload."""

    name: str
    link: str | None = None
    author_id: str | None = None
    status: str | None = None


class Reference(BaseModel):
    """One bibliographic reference extracted heuristically from the article body."""

    raw: str
    order: int


class ArticleMetadata(BaseModel):
    """Parsed metadata of one article — what the metadata stage produces."""

    model_config = ConfigDict(frozen=False)

    slug: str
    title: str
    authors: list[AuthorRef] = Field(default_factory=list)
    abstract: str | None = None
    keywords: list[str] = Field(default_factory=list)
    journal: str | None = None
    year: int | None = None
    issue: str | None = None
    volume: str | None = None
    issn: str | None = None
    eissn: str | None = None
    publisher: str | None = None
    udc: str | None = None
    doi: str | None = None
    category: str
    tags: list[str] = Field(default_factory=list)
    article_url: str
    pdf_url: str | None = None
    is_vak: bool = False
    source_map: dict[str, str] = Field(default_factory=dict)


class Article(ArticleMetadata):
    """Full article record — metadata plus body, refs, S3 keys, status."""

    references: list[Reference] = Field(default_factory=list)
    full_text: str | None = None
    s3_pdf_key: str | None = None
    s3_fulltext_key: str | None = None
    s3_metadata_key: str | None = None
    content_hash: str | None = None
    status: ArticleStatus = ArticleStatus.PENDING
