"""Schema.org ScholarlyArticle microdata parser."""

from __future__ import annotations

from selectolax.parser import HTMLParser

from scraper.parsing.dom import attr_of, text_of


def parse_scholarly_article(tree: HTMLParser) -> dict[str, object]:
    """Extract the ``itemprop`` fields of the ``ScholarlyArticle`` block."""
    root = tree.css_first('[itemtype="http://schema.org/ScholarlyArticle"]')
    if root is None:
        return {}
    return {
        "title": text_of(root.css_first('[itemprop="headline"]')) or None,
        "abstract": text_of(root.css_first('[itemprop="description"]')) or None,
        "keywords": _split_keywords(root.css_first('[itemprop="keywords"]')),
        "year": _parse_year(root.css_first('[itemprop="datePublished"]')),
        "category": text_of(root.css_first('[itemprop="articleSection"]')) or None,
    }


def _split_keywords(node) -> list[str]:
    raw = text_of(node)
    if not raw:
        return []
    parts = [p.strip() for p in raw.replace(";", ",").split(",")]
    return [p for p in parts if p]


def _parse_year(node) -> int | None:
    if node is None:
        return None
    raw = attr_of(node, "datetime") or text_of(node)
    digits = "".join(ch for ch in raw if ch.isdigit())
    if len(digits) < 4:
        return None
    try:
        return int(digits[:4])
    except ValueError:
        return None
