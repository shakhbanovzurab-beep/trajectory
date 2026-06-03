"""Synthetic ``text_vec`` that emulates a real e5 embedding of resume / JD text.

Both a student and a matching vacancy describe the same skills, tools and
documentation sections, so their texts embed close together. We reproduce this
by projecting a shared *skill* multi-hot through one fixed random matrix: pairs
with overlapping tools/sections land near each other in the 384-d text space,
giving the two-tower a genuine, fine-grained (not just family-level) signal.
"""

from __future__ import annotations

import numpy as np

from recsys import catalogues as cat

# Shared skill vocabulary spanning tools, roles, normatives, doc sections, objects.
_VOCAB = (
    list(cat.TOOL_SLUGS) + list(cat.ROLE_SLUGS) + list(cat.NORMATIVE_SLUGS)
    + list(cat.DOC_SECTION_SLUGS) + list(cat.OBJECT_TYPE_SLUGS)
)
_IX = {slug: i for i, slug in enumerate(_VOCAB)}
DIM = len(_VOCAB)


def make_projection(rng: np.random.Generator, text_dim: int) -> np.ndarray:
    return rng.normal(0, 1, size=(DIM, text_dim)).astype(np.float32)


def _set(vec: np.ndarray, slugs, value: float = 1.0) -> None:
    for slug in slugs or ():
        i = _IX.get(slug)
        if i is not None:
            vec[i] = value


def _skill_vector(record: dict, *, is_student: bool) -> np.ndarray:
    vec = np.zeros(DIM, dtype=np.float32)
    if is_student:
        for slug, level in (record.get("tool_levels") or {}).items():
            i = _IX.get(slug)
            if i is not None:
                vec[i] = float(level) / 5.0
        _set(vec, record.get("target_roles"))
        _set(vec, record.get("normatives"))
        _set(vec, record.get("doc_sections"))
    else:
        for req in record.get("required_tools") or ():
            i = _IX.get(req.get("tool_slug"))
            if i is not None:
                vec[i] = float(req.get("min_level", 1)) / 5.0
        _set(vec, [record.get("direction")] if record.get("direction") else [])
        _set(vec, record.get("required_normatives"))
        _set(vec, record.get("documentation_section"))
    _set(vec, record.get("object_types"))
    return vec


def text_vec(
    proj: np.ndarray, record: dict, rng: np.random.Generator, *, is_student: bool, noise: float = 0.35,
) -> list[float]:
    """Project the entity's skills into the shared text space and L2-normalize."""
    x = _skill_vector(record, is_student=is_student) @ proj
    x = x + rng.normal(0, noise, size=x.shape).astype(np.float32)
    norm = float(np.linalg.norm(x)) or 1.0
    return (x / norm).tolist()
