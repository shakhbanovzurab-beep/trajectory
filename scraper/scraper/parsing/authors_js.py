"""Authors are emitted inside a JS ``var authors = app.element(..., {authors:[…]})`` call.

CyberLeninka does not expose them as HTML; we extract the JSON payload with a
narrow regex and validate it through pydantic.
"""

from __future__ import annotations

import json
import re

from scraper.models.article import AuthorRef

_AUTHORS_RE = re.compile(r'"authors"\s*:\s*(\[[^\]]*\])', re.DOTALL)


def parse_authors_var(html: str) -> list[AuthorRef]:
    """Return the authors array, empty when the JS block is absent or malformed."""
    match = _AUTHORS_RE.search(html)
    if not match:
        return []
    try:
        raw = json.loads(match.group(1))
    except json.JSONDecodeError:
        return []
    return [_normalize(item) for item in raw if isinstance(item, dict)]


def _normalize(item: dict) -> AuthorRef:
    """One author dict from the JS payload → :class:`AuthorRef`."""
    return AuthorRef(
        name=str(item.get("name") or "").strip(),
        link=str(item.get("link") or "") or None,
        author_id=str(item.get("id") or "") or None,
        status=str(item.get("status") or "") or None,
    )
