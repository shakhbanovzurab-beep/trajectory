"""Late-fee compensation calculator for overdue side-jobs."""

from __future__ import annotations

import math
from datetime import datetime, timezone

DEFAULT_PCT_PER_DAY = 5.0
DEFAULT_CAP_PCT = 30.0


def calc_late_fee_pct(job) -> float:
    if job.overdue_at is None:
        return 0.0
    now = datetime.now(timezone.utc)
    elapsed = (now - job.overdue_at).total_seconds()
    days_late = max(1, math.ceil(elapsed / 86400))
    compensation = job.compensation or {}
    pct_per_day = float(compensation.get("late_fee_pct_per_day", DEFAULT_PCT_PER_DAY))
    cap = float(compensation.get("late_fee_cap_pct", DEFAULT_CAP_PCT))
    return min(days_late * pct_per_day, cap)
