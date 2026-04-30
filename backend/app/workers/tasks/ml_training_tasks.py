"""Weekly ML ranker training task (Sunday 03:00 UTC)."""

from __future__ import annotations

import logging
from datetime import datetime, timezone

from app.database import async_session

logger = logging.getLogger(__name__)

_WINDOW_DAYS = 90


async def ml_weekly_training(ctx: dict) -> dict:
    """Train CatBoost ranker on recent outcome data."""
    from app.ml import training as ml_training
    from app.models.ml_model import MLTrainingRun

    logger.info("ML training: starting weekly run")
    started = datetime.now(timezone.utc)
    run_id = 0

    async with async_session() as db:
        run = MLTrainingRun(
            started_at=started,
            status="running",
            data_window_days=_WINDOW_DAYS,
        )
        db.add(run)
        await db.flush()
        run_id = run.id

        try:
            metrics = await ml_training.run_training(db, run_id, _WINDOW_DAYS)
            run.status = "succeeded"
            run.finished_at = datetime.now(timezone.utc)
            run.n_examples = metrics.get("n_train", 0)
            await db.commit()
            logger.info("ML training: complete — %s", metrics)
            return metrics
        except Exception as exc:
            run.status = "failed"
            run.error = str(exc)[:500]
            run.finished_at = datetime.now(timezone.utc)
            await db.commit()
            logger.exception("ML training: failed — %s", exc)
            return {"status": "failed", "error": str(exc)}
