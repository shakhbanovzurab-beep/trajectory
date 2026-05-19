"""``citation_*``, OpenGraph and ``eprints.*`` meta-tag parsers."""

from __future__ import annotations

from selectolax.parser import HTMLParser

from scraper.parsing.dom import first_meta, meta_content


def parse_citation_meta(tree: HTMLParser) -> dict[str, object]:
    """Extract fields advertised via the standard ``citation_*`` meta tags."""
    return {
        "title": first_meta(tree, name="citation_title"),
        "authors": meta_content(tree, name="citation_author"),
        "abstract": first_meta(tree, name="citation_abstract"),
        "keywords": _split_keywords(first_meta(tree, name="citation_keywords")),
        "journal": first_meta(tree, name="citation_journal_title"),
        "year": _parse_year(first_meta(tree, name="citation_publication_date")),
        "issue": first_meta(tree, name="citation_issue"),
        "volume": first_meta(tree, name="citation_volume"),
        "issn": first_meta(tree, name="citation_issn"),
        "eissn": first_meta(tree, name="citation_eissn"),
        "publisher": first_meta(tree, name="citation_publisher"),
        "pdf_url": first_meta(tree, name="citation_pdf_url"),
    }


def parse_opengraph(tree: HTMLParser) -> dict[str, str | None]:
    """Extract the OpenGraph fields we care about (fallback metadata source)."""
    return {
        "title": first_meta(tree, prop="og:title"),
        "description": first_meta(tree, prop="og:description"),
        "url": first_meta(tree, prop="og:url"),
    }


def parse_eprints(tree: HTMLParser) -> dict[str, str | None]:
    """``eprints.*`` fields — CyberLeninka emits abstract + eissn under this prefix."""
    return {
        "abstract": first_meta(tree, name="eprints.abstract"),
        "eissn": first_meta(tree, name="eprints.eissn"),
    }


def _split_keywords(raw: str | None) -> list[str]:
    """Comma- or semicolon-separated keyword list → trimmed unique items."""
    if not raw:
        return []
    parts = [p.strip() for p in raw.replace(";", ",").split(",")]
    seen: list[str] = []
    for part in parts:
        if part and part not in seen:
            seen.append(part)
    return seen


def _parse_year(raw: str | None) -> int | None:
    """Pull a 4-digit year out of a ``citation_publication_date`` value."""
    if not raw:
        return None
    digits = "".join(ch for ch in raw if ch.isdigit())
    if len(digits) < 4:
        return None
    try:
        return int(digits[:4])
    except ValueError:
        return None
