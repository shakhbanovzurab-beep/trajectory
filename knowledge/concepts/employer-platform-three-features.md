---
title: "Employer Platform — Three Features Shipped 2026-05-31"
aliases: [employer-three-features, multi-hr-ship, private-side-job-chat, candidate-resume-access]
tags: [employer, frontend, backend, shipping, project]
sources:
  - "daily/2026-05-31.md"
created: 2026-06-03
updated: 2026-06-03
---

# Employer Platform — Three Features Shipped 2026-05-31

A single ship on 2026-05-31 delivered three employer-side platform features to `main` on both GitHub and GitLab remotes: (1) a private chat scoped to each side-job between employer and student, (2) candidate profile and resume access for any authenticated employer, and (3) multi-HR shared access within a company across vacancies and candidate dialogs. The ship landed three Alembic migrations (`r2s3t4u5v6w7 → s3t4u5v6w7x8 → t4u5v6w7x8y9`) and was gated on patching a self-introduced stored XSS before commit.

## Key Points

- **Task 1 — Private side-job chat:** Per-side-job conversation between the participating employer and student, separate from the main DM thread
- **Task 2 — Candidate profile + resume access:** Any authenticated employer can view candidate profiles and resumes; the prior `_has_invitation` gate was removed as a deliberate product decision (PII access broadened with awareness)
- **Task 3 — Multi-HR company access:** Multiple HR users in one company share access to vacancies and candidate dialogs; deliberately scoped to exclude side-jobs (see [[concepts/multi-hr-side-jobs-boundary]] for why)
- Migration chain: `r2s3t4u5v6w7 → s3t4u5v6w7x8 → t4u5v6w7x8y9` — three migrations applied as part of the ship
- Stored XSS in `EmployerCandidates.tsx` (unvalidated `href` on candidate `github`/`linkedin` fields) was discovered during a self-initiated security pass and patched before the commit landed — the commit was held even after "Принято" until the fix was in

## Details

The three features are independent in user-visible terms but were bundled because they share the same employer-side surface area and migration layer. Task 1 (private side-job chat) extends the side-jobs flow by giving each engagement its own conversation thread, distinct from the platform DM channels. This keeps job-specific coordination separate from general messaging and preserves the per-handshake audit trail. Task 2 (candidate access) generalizes who can view candidate profiles and resumes — previously gated by an invitation relationship, now open to any authenticated employer. The product framing is that resume visibility is the platform's value proposition for employers; gating it on invitations created friction without meaningful protection because invitations were easy to obtain.

Task 3 (multi-HR) is the largest of the three structurally. It introduces a model where multiple HR users within the same company share read/write access to vacancies and candidate conversations. The design constraint that mattered most was deciding which surfaces to extend and which to exclude. Vacancies, candidate dialogs, and resume access all extended cleanly because their data model is per-company or per-user-pair without per-employer financial bindings. Side-jobs were deliberately excluded because their escrow, wallet, and НЭП handshake (see [[concepts/nep-digital-signature]]) are tied to a specific signing employer — extending multi-HR there would have required redesigning the participant model rather than expanding access.

The shipping process had two notable wrinkles. First, during commit assembly `git status` appeared empty for Task 2 files; investigation found Task 2 had been committed earlier in the session (HEAD `6cb607a`) and the working tree only held Tasks 1 and 3 plus the XSS fix. Nothing was lost — the diagnostic lesson was that session output corruption can make `git status` misleading, and verifying via `git diff HEAD -- <path>` for specific files is the reliable check. Second, the security pass flagged the XSS *after* the user had said "Принято." The response was to refuse the commit until the fix landed — a known vulnerability shouldn't ship even on explicit user command. See [[concepts/react-href-xss-validation]] for the general pattern.

## Related Concepts

- [[concepts/multi-hr-side-jobs-boundary]] — Why Task 3 stopped at vacancies/candidates and did not extend to side-jobs
- [[concepts/react-href-xss-validation]] — The XSS class that was patched before this ship landed
- [[concepts/side-jobs-module]] — The module that hosts the per-side-job private chat from Task 1 and whose escrow model excludes it from multi-HR sharing
- [[concepts/nep-digital-signature]] — The signature mechanism that binds side-jobs to a single signing employer, motivating the multi-HR exclusion
- [[concepts/current-user-idor-safe-endpoint]] — Authorization model used elsewhere; resume access broadening intentionally relaxed a similar gate

## Sources

- [[daily/2026-05-31.md]] — Session (14:07): Three features shipped to GitHub + GitLab `main`; migration chain `r2s3t4u5v6w7 → s3t4u5v6w7x8 → t4u5v6w7x8y9`; stored XSS patched before commit; multi-HR scope deliberately excluded side-jobs; `git status` appeared empty for Task 2 because it was already committed earlier in the session
