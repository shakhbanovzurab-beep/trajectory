"""Extract the article body text + heuristic reference list."""

from __future__ import annotations

import re

from selectolax.parser import HTMLParser, Node

from scraper.models.article import Reference

# CyberLeninka wraps the body in <div class="ocr"> or <div itemprop="articleBody">.
_BODY_SELECTORS = (
    'div[itemprop="articleBody"]',
    "div.ocr",
    "div.article-text",
)
_REF_HEADERS = ("список литературы", "литература", "references", "библиограф")


def extract_body_text(html: str) -> str:
    """Return cleaned, single-spaced body text. Empty when no body block is found."""
    tree = HTMLParser(html)
    node = _first_match(tree, _BODY_SELECTORS)
    if node is None:
        return ""
    return _clean(node.text(separator=" "))


def extract_references(body_text: str) -> list[Reference]:
    """Heuristically split ``body_text`` at a "Список литературы"-style header."""
    head = _find_ref_header(body_text)
    if head < 0:
        return []
    tail = body_text[head:]
    return list(_iter_numbered_refs(tail))


def _first_match(tree: HTMLParser, selectors: tuple[str, ...]) -> Node | None:
    for sel in selectors:
        node = tree.css_first(sel)
        if node is not None:
            return node
    return None


def _clean(text: str) -> str:
    """Collapse whitespace runs to a single space."""
    return re.sub(r"\s+", " ", text).strip()


def _find_ref_header(text: str) -> int:
    """Return index where the references section starts (after the header) or -1."""
    lowered = text.lower()
    best = -1
    for header in _REF_HEADERS:
        pos = lowered.find(header)
        if pos >= 0 and (best < 0 or pos < best):
            best = pos + len(header)
    return best


def _iter_numbered_refs(text: str):
    """Yield ``Reference`` items split by ``1.`` / ``2.`` style numbering."""
    items = re.split(r"(?<!\w)(\d{1,3})\.\s+", text)
    # split returns: [pre, num1, body1, num2, body2, ...] — skip ``pre``.
    pairs = zip(items[1::2], items[2::2], strict=False)
    for order_str, body in pairs:
        cleaned = _clean(body)
        if len(cleaned) < 8:
            continue
        try:
            order = int(order_str)
        except ValueError:
            continue
        yield Reference(raw=cleaned[:2000], order=order)
