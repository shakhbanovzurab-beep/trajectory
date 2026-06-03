---
title: "Multi-HR Access Boundary — Side-Jobs Excluded"
aliases: [multi-hr-scope-limit, multi-hr-side-jobs-boundary, employer-team-access, multi-hr-escrow-conflict]
tags: [architecture, employer, side-jobs, access-control, multi-tenancy, decisions]
sources:
  - "daily/2026-05-31.md"
created: 2026-06-03
updated: 2026-06-03
---

# Multi-HR Access Boundary — Side-Jobs Excluded

The multi-HR feature shipped on 2026-05-31 lets multiple HR users within the same company share access to vacancies and candidate communications. It deliberately does **not** extend to side-jobs (подработки). Side-jobs carry a per-employer NDA handshake, an escrow flow, and a wallet — all tied to a specific employer identity, not a company-wide team. Letting a second HR act on another HR's side-job would break the financial and legal model rather than improve collaboration.

## Key Points

- Multi-HR access covers vacancies, candidate dialogs, and shared candidate profiles within a company
- Side-jobs are intentionally outside the multi-HR scope — NDA handshake, escrow holds, and the wallet balance are bound to a single employer record
- The boundary is structural, not a permissions toggle: extending multi-HR to side-jobs requires reworking the participant/escrow model, not flipping a flag
- Future support for multi-HR on side-jobs is possible but tracked as a separate task — it is a model change, not an authorization expansion
- The decision was made during shipping of the three employer features and is documented as the reason the third feature stopped at vacancies/candidates rather than covering the full employer surface

## Details

The simplest mental model for multi-HR is "any HR in the company sees what any other HR sees." For vacancies this works cleanly: vacancies belong to the company, candidates apply to the vacancy, and HR conversations are scoped to the vacancy. Adding a second HR adds a viewer; nothing about the data model has to change. Candidate profile and resume access have a similar shape — the profile is a per-user artifact, not a per-employer artifact, so any authenticated employer can view it (the gate that previously required an invitation was removed deliberately as a product decision; see [[concepts/employer-platform-three-features]]).

Side-jobs break that model. Each side-job carries a [[concepts/nep-digital-signature]]-backed handshake between one named employer and one student. The handshake is the legal anchor for the engagement; an HR signature is the employer's signature for ФЗ-63 purposes, not "the company's." The escrow flow holds funds tied to that handshake, and the wallet that releases those funds is per-employer. If a second HR were given write access — accepting a candidate, completing the job, releasing escrow — the system would have no way to attribute the action under the existing model: was it the original employer acting through a delegate, or a different employer acting on someone else's contract? The signature trail would become ambiguous, and the escrow attribution would lose its 1:1 binding to the signer.

Resolving this is a model change. The participant table would need to support a notion of "employer team acting on behalf of signing employer," the signature flow would need delegation semantics that ФЗ-63 НЭП may or may not allow without a separate signature per delegate, and the wallet/escrow ledger would need to track which team member triggered each transition without losing the original employer's accountability. None of these were in scope for the May 31 ship, so the decision was to land multi-HR on the surfaces where it is a pure access expansion (vacancies, candidates, resume) and leave side-jobs for a dedicated future task with its own design pass.

## Related Concepts

- [[concepts/side-jobs-module]] — The module whose escrow/handshake/wallet model is incompatible with naive multi-HR sharing
- [[concepts/nep-digital-signature]] — The legal signature mechanism that binds each handshake to a specific signing employer; multi-HR delegation would have to either thread a separate signature per HR or extend the НЭП model
- [[concepts/employer-platform-three-features]] — The ship that introduced multi-HR; documents which surfaces are covered and which are deliberately excluded
- [[concepts/current-user-idor-safe-endpoint]] — Related access-model principle: scoping authorization to identity at the boundary rather than via shared flags

## Sources

- [[daily/2026-05-31.md]] — Session (14:07): "Did NOT extend multi-HR access to side-jobs — their NDA handshake/escrow/wallet are tied to a specific employer, blind sharing would break the financial/legal flow. Left as separate future task."
