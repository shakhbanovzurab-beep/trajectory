"""SQL utility helpers."""


def escape_like(value: str) -> str:
    """Escape special LIKE/ILIKE characters so they match literally."""
    return value.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")
