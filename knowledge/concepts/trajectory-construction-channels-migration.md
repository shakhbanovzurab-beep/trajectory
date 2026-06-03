---
title: "Trajectory Construction Channels Migration"
aliases: [obsolete-channels, course-channels-retirement, stroitelnye-napravleniya, channel-seed-migration]
tags: [backend, channels, seed-data, domain, construction]
sources:
  - "daily/2026-05-30.md"
created: 2026-06-03
updated: 2026-06-03
---

# Trajectory Construction Channels Migration

On 2026-05-30 Trajectory retired its legacy `course_*` channel slugs and seeded 8 new channels representing строительные направления (construction specializations). The migration is driven by an `OBSOLETE_CHANNELS` constant in `backend/app/db_ddl.py` that lists slugs to retire, paired with the new seed set written into the same module. This reflects Trajectory's positioning as a platform for construction students — the legacy course-based channels were a holdover from the earlier Datrix DS/job-market codebase.

## Key Points

- `OBSOLETE_CHANNELS` list in `backend/app/db_ddl.py` enumerates legacy `course_*` channel slugs to deactivate
- 8 new channels seeded representing core construction specializations (строительные направления)
- Migration runs through the existing channel-seeding path in `db_ddl.py`, not via a separate Alembic migration — DDL bootstrap handles both retire and seed in one pass
- Channel slug taxonomy is now domain-aligned with Trajectory's строительная направленность rather than the generic course-numbering inherited from Datrix
- Shipped in commit `5edf93b` alongside dashboard, analytics, resume-delete, and employer-filter changes

## Details

Trajectory's chat module organizes group conversations by channel, each identified by a stable slug. The original seed set used `course_*` slugs that mirrored the academic year structure inherited from the project's earlier life as a generic student platform. As Trajectory's product focus narrowed to construction students, those slugs no longer matched how users naturally segmented conversations — students wanted channels for their specialization (e.g., промышленное строительство, городское планирование), not their academic year.

The migration is intentionally simple. `OBSOLETE_CHANNELS` is a flat list of legacy slugs that the channel-seeding code knows to mark inactive (rather than delete — preserving message history and any in-flight references). The new строительные направления channels are added to the active seed set so the next startup creates them with the correct slugs, names, and metadata. Putting both halves in `db_ddl.py` keeps the migration tied to the schema bootstrap path that already runs on every deploy, avoiding a separate Alembic migration for what is essentially seed-data evolution.

The change is consistent with the broader product trajectory captured in the user-memory note that the live product targets строительная направленность and the DS/job-market code is legacy Datrix. Channel slugs are one of the most visible places where that domain shift surfaces — channel names appear in the sidebar, in URL paths, and in notifications. Renaming them after launch would have been disruptive; retiring legacy slugs and seeding new ones lets the product taxonomy evolve cleanly while leaving historical data in place.

## Related Concepts

- [[concepts/channel-admin-system]] — Per-channel admin permissions apply to the new construction-direction channels just as they did to the legacy course channels; no schema change needed
- [[concepts/livekit-livestream-channels]] — Livestreaming infrastructure is channel-scoped; the new channels inherit the same livestream capability
- [[concepts/peer-dependency-pruning-hazard]] — Shipped in the same commit (`5edf93b`); the CI failure from that commit exposed an unrelated dependency issue

## Sources

- [[daily/2026-05-30.md]] — Session (18:16): `OBSOLETE_CHANNELS` constant in `backend/app/db_ddl.py` retires legacy `course_*` channel slugs; 8 new строительные направления channels seeded; shipped in commit `5edf93b`
