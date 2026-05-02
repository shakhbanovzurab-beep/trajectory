"""Submission templates for side-jobs (specialised for the construction faculty).

Five templates: drawing, calculation, fieldwork, photo_report, general.
Each template defines a SubmissionRequirements profile that the wizard
prefills and the submission service enforces on finalize.
"""

from __future__ import annotations

from dataclasses import dataclass
from fastapi import HTTPException


_DRAWING_MIME = (
    "application/pdf",
    "image/vnd.dwg",
    "application/acad",
    "image/png",
    "image/jpeg",
)
_CALCULATION_MIME = (
    "application/pdf",
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "application/vnd.ms-excel",
    "text/csv",
)
_PHOTO_MIME = ("image/jpeg", "image/png", "image/heic", "image/webp")


@dataclass(frozen=True)
class SubmissionRequirements:
    min_files: int = 0
    min_photos: int = 0
    require_geo: bool = False
    require_exif: bool = False
    require_summary: bool = False
    allowed_kinds: tuple[str, ...] = ()
    allowed_mime: tuple[str, ...] = ()


TEMPLATES: dict[str, SubmissionRequirements] = {
    "drawing": SubmissionRequirements(
        min_files=1,
        allowed_kinds=("drawing", "document"),
        allowed_mime=_DRAWING_MIME,
        require_summary=False,
    ),
    "calculation": SubmissionRequirements(
        min_files=1,
        allowed_kinds=("calculation", "document"),
        allowed_mime=_CALCULATION_MIME,
        require_summary=True,
    ),
    "fieldwork": SubmissionRequirements(
        min_photos=3,
        allowed_kinds=("photo", "geo"),
        allowed_mime=_PHOTO_MIME,
        require_geo=True,
        require_exif=True,
    ),
    "photo_report": SubmissionRequirements(
        min_photos=5,
        allowed_kinds=("photo",),
        allowed_mime=_PHOTO_MIME,
        require_exif=True,
    ),
    "general": SubmissionRequirements(min_files=1),
}


def get_template(name: str) -> SubmissionRequirements:
    template = TEMPLATES.get(name)
    if template is None:
        raise HTTPException(400, f"Неизвестный шаблон задачи: {name}")
    return template


def to_dict(req: SubmissionRequirements) -> dict[str, object]:
    return {
        "min_files": req.min_files,
        "min_photos": req.min_photos,
        "require_geo": req.require_geo,
        "require_exif": req.require_exif,
        "require_summary": req.require_summary,
        "allowed_kinds": list(req.allowed_kinds),
        "allowed_mime": list(req.allowed_mime),
    }


@dataclass
class _Counts:
    files: int = 0
    photos: int = 0


def _count_attachments(attachments: list[dict]) -> _Counts:
    counts = _Counts()
    for a in attachments:
        counts.files += 1
        if (a.get("kind") == "photo") or str(a.get("mime", "")).startswith("image/"):
            counts.photos += 1
    return counts


def _check_counts(req: SubmissionRequirements, counts: _Counts) -> None:
    if counts.files < req.min_files:
        raise HTTPException(400, f"Минимум файлов: {req.min_files}")
    if counts.photos < req.min_photos:
        raise HTTPException(400, f"Минимум фото: {req.min_photos}")


def _check_metadata(
    req: SubmissionRequirements,
    attachments: list[dict],
    summary: str | None,
) -> None:
    if req.require_summary and not (summary or "").strip():
        raise HTTPException(400, "Краткое описание обязательно для этого шаблона")
    if req.require_geo and not any(a.get("geo") for a in attachments):
        raise HTTPException(400, "Хотя бы один файл должен содержать гео-метки")
    if req.require_exif and not any(a.get("exif") for a in attachments):
        raise HTTPException(400, "Фото должны содержать EXIF (камера/дата)")


def validate_submission(
    template_name: str,
    attachments: list[dict] | None = None,
    summary: str | None = None,
) -> None:
    """Raise HTTPException(400) with a Russian message if requirements aren't met."""
    items = attachments or []
    req = get_template(template_name)
    counts = _count_attachments(items)
    _check_counts(req, counts)
    _check_metadata(req, items, summary)
