"""Facade that combines every parser into one metadata / fulltext extraction."""

from __future__ import annotations

from dataclasses import dataclass

from scraper.models.article import ArticleMetadata, AuthorRef, Reference
from scraper.parsing.authors_js import parse_authors_var
from scraper.parsing.dom import parse
from scraper.parsing.fulltext_extract import extract_body_text, extract_references
from scraper.parsing.heuristics import guess_doi, guess_udc
from scraper.parsing.meta_tags import parse_citation_meta, parse_eprints, parse_opengraph
from scraper.parsing.microdata import parse_scholarly_article


@dataclass(frozen=True)
class _Sources:
    """Bundle of every parser's output for one article HTML."""

    citation: dict[str, object]
    micro: dict[str, object]
    eprints: dict[str, str | None]
    og: dict[str, str | None]
    is_vak: bool


def _collect_sources(html: str) -> _Sources:
    """Run every parser once over the article HTML tree."""
    tree = parse(html)
    return _Sources(
        citation=parse_citation_meta(tree),
        micro=parse_scholarly_article(tree),
        eprints=parse_eprints(tree),
        og=parse_opengraph(tree),
        is_vak=tree.css_first("div.label.vak") is not None,
    )


def _resolved_title(sources: _Sources, slug: str) -> str:
    """Title precedence: citation → microdata → og:title → slug."""
    for candidate in (sources.citation.get("title"), sources.micro.get("title"), sources.og.get("title")):
        if candidate:
            return str(candidate).strip()
    return slug


def _resolved_abstract(sources: _Sources) -> str | None:
    """Abstract precedence: citation → microdata → eprints → og:description."""
    candidate = (
        sources.citation.get("abstract")
        or sources.micro.get("abstract")
        or sources.eprints.get("abstract")
        or sources.og.get("description")
    )
    return _as_str(candidate)


def _resolved_keywords(sources: _Sources) -> list[str]:
    """Keywords are taken from citation; microdata is the fallback."""
    raw = sources.citation.get("keywords") or sources.micro.get("keywords") or []
    return list(raw) if isinstance(raw, list) else []


def _resolved_year(sources: _Sources) -> int | None:
    """Year from citation, falling back to the microdata ``datePublished``."""
    candidate = sources.citation.get("year") or sources.micro.get("year")
    return candidate if isinstance(candidate, int) else None


def _tags(sources: _Sources) -> list[str]:
    """Tag set seeded from the microdata ``articleSection``."""
    section = sources.micro.get("category")
    return [section] if isinstance(section, str) and section else []


class Extractor:
    """Pure orchestration on top of ``scraper.parsing.*`` — no I/O."""

    @staticmethod
    def extract_metadata(html: str, *, slug: str, article_url: str, category: str) -> ArticleMetadata:
        """Build :class:`ArticleMetadata` by combining every parser. citation > microdata > others."""
        sources = _collect_sources(html)
        title = _resolved_title(sources, slug)
        return ArticleMetadata(
            slug=slug,
            title=title,
            authors=_authors(html, sources.citation.get("authors") or []),
            abstract=_resolved_abstract(sources),
            keywords=_resolved_keywords(sources),
            journal=_as_str(sources.citation.get("journal")),
            year=_resolved_year(sources),
            issue=_as_str(sources.citation.get("issue")),
            volume=_as_str(sources.citation.get("volume")),
            issn=_as_str(sources.citation.get("issn")),
            eissn=_as_str(sources.citation.get("eissn") or sources.eprints.get("eissn")),
            publisher=_as_str(sources.citation.get("publisher")),
            udc=guess_udc(html),
            doi=guess_doi(html),
            category=category,
            tags=_tags(sources),
            article_url=article_url,
            pdf_url=_as_str(sources.citation.get("pdf_url")) or _default_pdf_url(article_url),
            is_vak=sources.is_vak,
            source_map={"title": "citation" if sources.citation.get("title") else "microdata"},
        )

    @staticmethod
    def extract_fulltext(html: str) -> tuple[str, list[Reference]]:
        """Return ``(body_text, references)`` from the article HTML."""
        body = extract_body_text(html)
        return body, extract_references(body)


def _authors(html: str, citation_authors: list[str]) -> list[AuthorRef]:
    """Prefer the rich JS payload; fall back to ``citation_author`` strings."""
    js_authors = parse_authors_var(html)
    if js_authors:
        return js_authors
    return [AuthorRef(name=name) for name in citation_authors if name]


def _as_str(value: object) -> str | None:
    """Coerce parser output to ``str`` / ``None``."""
    if value is None or value == "":
        return None
    return str(value).strip() or None


def _default_pdf_url(article_url: str) -> str:
    """Apply CyberLeninka's ``…/pdf`` convention when ``citation_pdf_url`` is absent."""
    return article_url.rstrip("/") + "/pdf"
