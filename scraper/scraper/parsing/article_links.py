"""Discovery-stage parsing: list articles on a category page; tell if more pages remain."""

from __future__ import annotations

from selectolax.parser import HTMLParser

_PREFIX = "/article/n/"


def extract_article_slugs(html: str) -> list[str]:
    """Return de-duplicated slugs (path tail after ``/article/n/``) on a category page."""
    tree = HTMLParser(html)
    slugs: list[str] = []
    seen: set[str] = set()
    for link in tree.css('a[href^="/article/n/"]'):
        href = link.attributes.get("href") or ""
        slug = _slug_from_href(href)
        if slug and slug not in seen:
            seen.add(slug)
            slugs.append(slug)
    return slugs


def has_next_page(html: str, current_page: int) -> bool:
    """Heuristic: a page links to the following page if and only if one exists."""
    needle = f"/{current_page + 1}"
    tree = HTMLParser(html)
    for link in tree.css('a[href*="/article/c/"]'):
        href = link.attributes.get("href") or ""
        if href.endswith(needle) or href.endswith(needle + "/"):
            return True
    return False


def _slug_from_href(href: str) -> str:
    """``/article/n/foo[/pdf|/viewer]`` → ``foo``. Empty when shape doesn't match."""
    if not href.startswith(_PREFIX):
        return ""
    tail = href[len(_PREFIX):]
    slug = tail.split("/", 1)[0]
    return slug.split("?")[0].split("#")[0]
