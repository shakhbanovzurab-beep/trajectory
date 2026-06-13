---
title: "«Моя траектория» Roadmap Feature"
aliases: [moya-traektoriya, roadmap-sh-style, trajectory-roadmap, learning-path-graph]
tags: [frontend, backend, feature, roadmap, ux, llm, education]
sources:
  - "daily/2026-06-03.md"
created: 2026-06-03
updated: 2026-06-03
---

# «Моя траектория» Roadmap Feature

«Моя траектория» (My Trajectory) is a personal learning-path visualization for Trajectory students, modelled on the roadmap.sh interactive roadmap style. It combines a backend orchestrator service that calls an LLM to generate per-user roadmap inputs against the student's profile, an Alembic migration chained onto head `u5v6w7x8y9z0`, and a frontend zig-zag graph UI where each topic opens as a right-side sheet. The sidebar entry sits in the **sidebar footer** with distinct dashed-amber styling rather than as a regular nav item, signalling it as a meta/dashboard feature rather than a content area. Shipped across commits `ed2c740` → `ebcca6c` → `a00a3fe` on 2026-06-03.

## Key Points

- Backend: orchestrator service generates roadmap inputs per user via an LLM call; the prompt lives in its own module to keep service functions small and below python-doctor's CC<15 limit
- Alembic chain: new migration applied onto head `u5v6w7x8y9z0`; CI runs `alembic upgrade head` so local dev doesn't need the Alembic deps installed
- Sidebar treatment: entry moved from regular nav into the sidebar **footer** with transparent background + **dashed amber border** to mark it as a meta-feature rather than a normal page
- Topic interaction: clicking a roadmap node opens `TrajectoryNodePanel` as a right-side Radix Dialog (no `Sheet` primitive exists in the codebase, so Dialog primitives are reused)
- Graph rendering: zig-zag layout via `grid-cols-2` so each row alternates left/right of a central spine; junction dots anchor connectors to the spine center, eliminating floating-connector artifacts; raw skill slugs are humanized through a new `anySlugLabel` cross-resolver over the existing `internshipsLabels.ts` catalogue
- Compact toolbar (profile selector + "Обновить" + "Пересобрать") kept slim top-right rather than deleted — it is the only entry point for regenerating the roadmap

## Details

The feature was delivered in two phases on 2026-06-03. The first phase landed the backend + initial frontend in one session, and the user immediately rejected the UI as not matching the roadmap.sh reference ("что за туфта??"). The second phase reworked the visual treatment across two rounds — first stripping the page chrome (no card frame, no page header, sidebar icon/word removed), then restyling the sidebar entry and the graph layout itself. The "delete twice, redo" cost was real, and even the second iteration did not converge — see the **Pending Rework** section below for the linear-matrix follow-up still owed.

On the backend side, the cyclomatic-complexity ceiling drove a specific refactor: a `build_inputs` function in the orchestrator service had CC=19 because it threaded several `if profile else` ternaries inline. python-doctor's CC<15 rule forced extracting the per-field decisions into a helper so the top-level function stayed flat. The prompt template was also extracted into its own module — partly to keep the service functions small, partly because LLM prompts evolve independently of the orchestration code and benefit from living in a dedicated file. The pattern generalizes: when a service function grows by accreting conditional branches, the cure is to extract the branches into a typed helper, not to suppress the rule. See [[concepts/python-doctor-cc-helper-extraction]].

On the frontend, two visual decisions matter beyond the cosmetic. First, the sidebar footer treatment communicates affordance: a dashed amber outline on a transparent background reads as "this is special, not a normal page link," which is the correct signal for a meta-feature like a roadmap. Second, the zig-zag grid layout solves the connector-artifact problem that plagued the first attempt. Floating dashed connectors that didn't visually touch the spine read as "crooked" or broken. Anchoring with `grid-cols-2` where the cell edge *is* the spine center, plus a small junction dot at each row, gives the eye a clean intersection at every connector. The skill-slug humanization (`anySlugLabel` resolving over `internshipsLabels.ts`) reuses an existing label catalogue rather than introducing a parallel mapping — the same principle as the [[concepts/trajectory-api-client-pattern]] rule of consulting the existing module before writing a new one.

The easter egg dialog had its own centering bug worth recording: it had originally been built with `<dialog open>`, which is **non-modal** and gets user-agent margin positioning rather than top-layer centering. Switching to a real `<dialog>` + `dialog.showModal()` puts the element in the browser's top layer (above all stacking contexts) and centers it. This also resolved a react-doctor a11y warning about a `<div role="dialog">` workaround. See [[concepts/native-dialog-showmodal-centering]].

## Pending Rework (User Feedback 2026-06-03 15:40)

After the 09:06 polish round shipped, the user rejected the zig-zag layout itself as still "графы которые скачут" (graphs that jump around). The next round must replace the zig-zag with a **linear matrix tree** modelled directly on roadmap.sh — nodes arranged on a stable vertical spine with clear linear progression, not the alternating left/right grid. The sidebar-footer placement and the dashed-amber styling are accepted; the graph rendering itself is the open item. This indicates the `grid-cols-2` alternating layout, while a cleaner intersection than the original floating connectors, is still not the target geometry — the target is closer to a straight column with branching, like roadmap.sh's published roadmaps. Implementation deferred to a future session.

## Related Concepts

- [[concepts/python-doctor-cc-helper-extraction]] — The CC=19 → <15 refactor in this feature's `build_inputs` is the canonical example
- [[concepts/native-dialog-showmodal-centering]] — The easter-egg dialog rework that landed in the same commit set
- [[concepts/trajectory-construction-channels-migration]] — Both this feature and the construction-channels migration push Trajectory's UX toward the строительная-направленность product positioning
- [[concepts/react-doctor-lint-patterns]] — Project-wide score (47 findings) made it hard to judge the feature's own contribution; same scope-pitfall family as [[concepts/react-doctor-diff-scope-pitfall]]
- [[concepts/trajectory-api-client-pattern]] — Same "reuse the existing module" instinct that drove `anySlugLabel` reusing `internshipsLabels.ts`

## Sources

- [[daily/2026-06-03.md]] — Session (09:06 #1): Backend orchestrator + Alembic migration onto head `u5v6w7x8y9z0`; LLM prompt extracted into own module; `build_inputs` CC=19 → <15 via helper extraction; initial UI rejected by user as not matching roadmap.sh
- [[daily/2026-06-03.md]] — Session (09:06 #2): Two rounds of polish — sidebar icon/header/card-frame stripped, topic-as-right-side-sheet via Radix Dialog, easter-egg centered via `<dialog>` + `showModal()`; sidebar button restyled transparent + dashed amber border in the **footer**; raw skill slugs humanized via new `anySlugLabel` cross-resolver; zig-zag roadmap via `grid-cols-2` with junction dots; commits `ed2c740..ebcca6c..a00a3fe` pushed to both `origin` and `gitlab`
- [[daily/2026-06-03.md]] — Session (15:40): User rejected the zig-zag layout — wants a linear matrix tree (roadmap.sh-style straight spine with branches, not alternating left/right); sidebar footer placement accepted; rework deferred
