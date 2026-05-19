"""Heuristic field guessers — DOI and UDC are not in CyberLeninka's HTML."""

from __future__ import annotations

import re

_DOI_RE = re.compile(r"\b10\.\d{4,9}/[-._;()/:A-Z0-9]+", re.IGNORECASE)
_UDC_RE = re.compile(
    r"(?:УДК|UDC|УДК\.|UDC\.)[\s:]*([0-9][0-9.\-\/(): ]{1,30}[0-9)])",
    re.IGNORECASE,
)


def guess_doi(text: str) -> str | None:
    """Return the first plausible DOI string found in ``text`` (None otherwise)."""
    match = _DOI_RE.search(text)
    if not match:
        return None
    doi = match.group(0).rstrip(").,;:")
    return doi if "/" in doi else None


def guess_udc(text: str) -> str | None:
    """Return the first ``УДК … `` value found in ``text``, or ``None``."""
    match = _UDC_RE.search(text)
    if not match:
        return None
    return match.group(1).strip().rstrip(".,;:")
