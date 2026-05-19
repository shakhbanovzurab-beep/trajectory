"""Repository facades — every DB read/write goes through one of these."""

from scraper.db.repositories.article_repo import ArticleRepo
from scraper.db.repositories.checkpoint_repo import CheckpointRepo
from scraper.db.repositories.dedup_repo import DedupRepo
from scraper.db.repositories.task_log_repo import TaskLogRepo

__all__ = ["ArticleRepo", "CheckpointRepo", "DedupRepo", "TaskLogRepo"]
