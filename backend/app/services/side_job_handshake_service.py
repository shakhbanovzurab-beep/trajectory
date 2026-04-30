"""Digital handshake — idempotent IP-timestamped acceptance of terms."""

from __future__ import annotations

import hashlib
from datetime import datetime, timezone

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.side_job import SideJob, SideJobHandshake

TERMS_VERSION = "1.0"
TERMS_TEXT = (
    "Стороны договорились о выполнении подработки на условиях, "
    "указанных в задании. Это электронное подтверждение фиксирует "
    "согласие с условиями по адресу указанного IP."
)
TERMS_HASH = hashlib.sha256(TERMS_TEXT.encode()).hexdigest()


async def accept(
    db: AsyncSession,
    job: SideJob,
    party: str,
    ip: str | None,
) -> SideJobHandshake:
    """Record handshake. Idempotent: if already done, return existing row."""
    existing = (await db.execute(
        select(SideJobHandshake).where(
            SideJobHandshake.side_job_id == job.id,
            SideJobHandshake.party == party,
        )
    )).scalar_one_or_none()
    if existing:
        return existing

    hs = SideJobHandshake(
        side_job_id=job.id,
        party=party,
        accepted_at=datetime.now(timezone.utc),
        ip=ip,
        terms_version=TERMS_VERSION,
        terms_hash=TERMS_HASH,
    )
    db.add(hs)
    await db.flush()
    return hs


async def get_handshakes(db: AsyncSession, job_id: str) -> list[SideJobHandshake]:
    rows = await db.execute(
        select(SideJobHandshake).where(SideJobHandshake.side_job_id == job_id)
    )
    return list(rows.scalars())


def both_signed(handshakes: list[SideJobHandshake]) -> bool:
    parties = {h.party for h in handshakes}
    return "employer" in parties and "student" in parties
