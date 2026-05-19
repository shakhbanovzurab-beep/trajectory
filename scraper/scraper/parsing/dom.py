"""selectolax helpers shared by every parser. Pure leaf — no I/O."""

from __future__ import annotations

from selectolax.parser import HTMLParser, Node


def parse(html: str) -> HTMLParser:
    """Return an :class:`HTMLParser` tree built from ``html``."""
    return HTMLParser(html)


def text_of(node: Node | None) -> str:
    """Trimmed text of a node, or empty string if ``None``."""
    if node is None:
        return ""
    return node.text(strip=True) or ""


def attr_of(node: Node | None, name: str) -> str:
    """``node.attributes[name]`` with empty-string fallback."""
    if node is None:
        return ""
    value = node.attributes.get(name)
    return value or ""


def meta_content(tree: HTMLParser, *, name: str | None = None, prop: str | None = None) -> list[str]:
    """Return ``content`` values of every ``<meta>`` matching ``name=`` or ``property=``."""
    if name:
        nodes = tree.css(f'meta[name="{name}"]')
    elif prop:
        nodes = tree.css(f'meta[property="{prop}"]')
    else:
        return []
    return [attr_of(n, "content") for n in nodes if attr_of(n, "content")]


def first_meta(tree: HTMLParser, *, name: str | None = None, prop: str | None = None) -> str | None:
    """First matching ``content`` value or ``None``."""
    values = meta_content(tree, name=name, prop=prop)
    return values[0] if values else None
