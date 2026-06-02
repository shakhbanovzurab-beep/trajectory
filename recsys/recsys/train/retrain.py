"""Full retrain entrypoint invoked by the scheduled job.

Run:  ``python -m recsys.train.retrain``

Pipeline: (optional) DB export → two-tower → GNN. The two-tower activation gate
decides whether the new version becomes active; serving picks it up lazily via
``reload_if_changed`` (and the optional Redis ``recsys:reload`` ping below).
"""

from __future__ import annotations

import asyncio
import logging

from recsys.config import settings
from recsys.train import train_gnn, train_two_tower

logger = logging.getLogger(__name__)


def _maybe_export() -> None:
    if not settings.database_url:
        logger.info("retrain: no RECSYS_DATABASE_URL — training on existing parquet")
        return
    from recsys.etl.export_from_db import export
    counts = asyncio.run(export())
    logger.info("retrain: exported %s", counts)


def _ping_reload() -> None:
    try:
        import redis
        redis.Redis.from_url(settings.redis_url).publish("recsys:reload", "1")
    except Exception as exc:  # noqa: BLE001 — reload ping is best-effort
        logger.warning("retrain: reload ping failed: %s", exc)


def run() -> dict:
    """Run the full retrain pipeline and return combined metrics."""
    _maybe_export()
    tower_metrics = train_two_tower.run()
    gnn_metrics = train_gnn.run()
    _ping_reload()
    return {"two_tower": tower_metrics, "gnn": gnn_metrics}


def main() -> None:
    logging.basicConfig(level=logging.INFO, format="%(levelname)s %(message)s")
    print("retrain metrics:", run())


if __name__ == "__main__":
    main()
