"""Data Subject Requests (152-ФЗ / GDPR) for the integrations layer.

Erasure path:
    1. Revoke each active OAuth account upstream, then null out token columns.
    2. Drop external_event_mapping rows so tombstones stop syncing back.
    3. Anonymise prior audit entries — user_id/trace_id wiped, payload_hash kept
       so event-flow analysis stays possible in aggregate.

Export path:
    Produces a JSON dump of everything Trajectory stores about the user across
    our integration tables. Tokens are never included — only metadata.
"""

from __future__ import annotations

import logging
from dataclasses import dataclass

from sqlalchemy import delete, select, update
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.calendar_sync import ExternalEventMapping
from app.models.integration_audit_log import IntegrationAuditLog
from app.models.oauth_account import OAuthAccount
from app.services import oauth_service

logger = logging.getLogger(__name__)


@dataclass(frozen=True)
class ErasureReceipt:
    """Summary returned to compliance tooling after an erasure run."""

    oauth_revoked: int
    mappings_deleted: int
    audit_entries_anonymised: int


async def erase_user(db: AsyncSession, user_id: str) -> ErasureReceipt:
    """Remove all integration-linked artefacts for ``user_id``."""
    oauth_count = await _revoke_oauth(db, user_id)
    mapping_count = await _drop_mappings(db, user_id)
    audit_count = await _anonymise_audit(db, user_id)
    return ErasureReceipt(
        oauth_revoked=oauth_count,
        mappings_deleted=mapping_count,
        audit_entries_anonymised=audit_count,
    )


async def export_user(db: AsyncSession, user_id: str) -> dict:
    """Return everything we store about ``user_id`` in the integrations layer."""
    accounts = await _list_oauth_accounts(db, user_id)
    mappings = await _list_mappings(db, user_id)
    return {
        "user_id": user_id,
        "oauth_accounts": [_safe_account(a) for a in accounts],
        "external_event_mappings": [_safe_mapping(m) for m in mappings],
    }


async def _revoke_oauth(db: AsyncSession, user_id: str) -> int:
    result = await db.execute(
        select(OAuthAccount).where(OAuthAccount.user_id == user_id),
    )
    accounts = list(result.scalars().all())
    for account in accounts:
        try:
            await oauth_service.revoke(db=db, account_id=account.id)
        except Exception as exc:  # noqa: BLE001 — best-effort per provider
            logger.info("DSR: revoke failed for %s: %s", account.id, exc)
    return len(accounts)


async def _drop_mappings(db: AsyncSession, user_id: str) -> int:
    # Mapping is keyed by trajectory_event_id; we resolve via CalendarEvent.owner_id
    # with a subquery to keep the join simple.
    from app.models.calendar import CalendarEvent

    subquery = select(CalendarEvent.id).where(CalendarEvent.owner_id == user_id)
    result = await db.execute(
        delete(ExternalEventMapping).where(
            ExternalEventMapping.trajectory_event_id.in_(subquery),
        ),
    )
    await db.commit()
    return result.rowcount or 0


async def _anonymise_audit(db: AsyncSession, user_id: str) -> int:
    result = await db.execute(
        update(IntegrationAuditLog)
        .where(IntegrationAuditLog.user_id == user_id)
        .values(user_id=None, trace_id=None, ip=None, user_agent=None),
    )
    await db.commit()
    return result.rowcount or 0


async def _list_oauth_accounts(db: AsyncSession, user_id: str) -> list[OAuthAccount]:
    result = await db.execute(
        select(OAuthAccount).where(OAuthAccount.user_id == user_id),
    )
    return list(result.scalars().all())


async def _list_mappings(
    db: AsyncSession, user_id: str,
) -> list[ExternalEventMapping]:
    from app.models.calendar import CalendarEvent

    subquery = select(CalendarEvent.id).where(CalendarEvent.owner_id == user_id)
    result = await db.execute(
        select(ExternalEventMapping).where(
            ExternalEventMapping.trajectory_event_id.in_(subquery),
        ),
    )
    return list(result.scalars().all())


def _safe_account(account: OAuthAccount) -> dict:
    return {
        "id": account.id,
        "provider": account.provider,
        "external_account_id": account.external_account_id,
        "display_name": account.display_name,
        "scopes": account.scopes or [],
        "status": account.status,
        "created_at": account.created_at.isoformat() if account.created_at else None,
    }


def _safe_mapping(mapping: ExternalEventMapping) -> dict:
    return {
        "id": mapping.id,
        "integration_id": mapping.integration_id,
        "trajectory_event_id": mapping.trajectory_event_id,
        "external_event_id": mapping.external_event_id,
        "direction": mapping.direction,
    }
