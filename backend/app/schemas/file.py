"""DTO для работы с файлами в персональном бакете."""

from datetime import datetime

from pydantic import BaseModel


class FileItem(BaseModel):
    key: str
    size: int
    last_modified: datetime
    url: str


class FileUrl(BaseModel):
    key: str
    url: str
