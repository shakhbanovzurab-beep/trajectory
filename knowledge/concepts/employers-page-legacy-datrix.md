---
title: "/employers Page = Legacy Datrix DS/ML Content (Brand Contradiction)"
aliases: [employers-legacy-datrix, employers-page-ds-content, employers-brand-contradiction, employers-rewrite-needed, datrix-ml-recruiting-residue]
tags: [project, employers, content, branding, construction, datrix-legacy, seo, rewrite-pending]
sources:
  - "daily/2026-06-14.md"
created: 2026-06-14
updated: 2026-06-14
---

# /employers Page = Legacy Datrix DS/ML Content (Brand Contradiction)

The public `/employers` page on `x-trajectory.ru` still serves content from the project's earlier life as Datrix — a Data Science / ML recruiting platform. As of 2026-06-14 the page describes hiring data scientists and ML engineers, which directly contradicts the platform's current positioning as a career start for construction students (ПГС, BIM, проектирование, геодезия, сметное дело). Because the page is publicly indexable and was given dedicated per-page meta (title + description) in the same 08:54 session via `useSeoMeta`, the brand contradiction is now actively being broadcast to crawlers and shared previews. A content rewrite is owed.

## Key Points

- `/employers` is one of the few public, indexable surfaces on the platform (most product pages are auth-gated; see [[concepts/seo-indexing-policy]])
- Content frames the employer-facing pitch around hiring DS/ML talent — verbatim residue from the Datrix product, never updated when Trajectory pivoted to construction students
- Per-page `title`/`description` were added on 2026-06-14 via `useSeoMeta` (previously /employers and 6 legal pages shared a single generic title); the *structure* is now correct, the *content* still needs to be rewritten
- The contradiction is bigger than a content cleanup task — it's structural brand drift on the public surface that LLMs and search engines see; until rewritten, Perplexity/ChatGPT summaries of "what does Trajectory's employer side do" will cite the DS framing
- Rewrite target audience: employers hiring строительных стажёров (ПГС, BIM-моделировщиков, сметчиков, геодезистов) — same target verticals as [[concepts/landing-seo-brand-voice]] and [[concepts/trajectory-construction-channels-migration]]

## Details

The pattern of "legacy product copy survives on a public surface that the new brand voice has forgotten about" is a common SEO/brand drift hazard during a product pivot. Trajectory has been deliberately reorienting away from generic AI/EdTech positioning toward строительная направленность — the landing brand voice was rewritten on the same day ([[concepts/landing-seo-brand-voice]]), the channel taxonomy was migrated to construction directions ([[concepts/trajectory-construction-channels-migration]]), and the indexing policy ([[concepts/seo-indexing-policy]]) closes off auth-gated routes that don't fit the construction narrative. But `/employers` slipped through every one of those passes because nobody re-read the page content — it kept rendering, the meta was generic, and the page wasn't on anyone's "needs construction framing" checklist.

The 08:54 per-page meta addition surfaced the problem unintentionally. Adding a `useSeoMeta` call to `/employers` and the six `/legal/*` pages was a small win on its own — those pages now have distinct titles in SERP instead of inheriting the SPA shell's default — but the act of writing the `/employers` description forced a confrontation with the actual page body. A reasonable description ("работодатели — найдите стажёров и студентов профильных строительных специальностей") would directly contradict the visible page content about DS/ML hiring. The honest options were (1) write a description matching the current page content and accept that the brand voice is broken there, or (2) write a description matching the new brand voice and accept that the page body needs to be rewritten next. The pragmatic call was to add per-page meta now (small effort, recovers SERP differentiation) and queue the content rewrite as the next P0 task on the SEO/landing track.

The content rewrite is not just text-replace work. The page's employer value proposition needs to be re-derived from the construction-internship product (kanban side-jobs, candidate access, multi-HR sharing — see [[concepts/employer-platform-three-features]]) instead of the Datrix DS-recruiting model. The schema markup (Organization, possibly EmploymentAgency) should reflect a construction-internship platform. The OG image variant for `/employers` shares should match the same construction visual language as the landing's [[concepts/og-image-playwright-generation]] artifact.

## Related Concepts

- [[concepts/landing-seo-brand-voice]] — The landing rewrite that established the construction brand voice; `/employers` is the next surface owed the same treatment
- [[concepts/trajectory-construction-channels-migration]] — Same domain-positioning shift driving the brand cleanup; the channel slugs were migrated, the `/employers` content was not
- [[concepts/seo-indexing-policy]] — The policy that keeps `/employers` publicly indexable while closing off most of the platform; means contradictions on this page have outsized SERP/LLM impact
- [[concepts/employer-platform-three-features]] — The actual current employer product surface (side-jobs, candidate access, multi-HR) that the rewritten `/employers` should describe instead of the Datrix DS pitch

## Sources

- [[daily/2026-06-14.md]] — Session (08:54): During per-page meta work for `/employers` via `useSeoMeta`, noted that page content is legacy Datrix DS/ML recruiting content directly contradicting the construction brand; per-page meta added (small win), content rewrite queued as the next major SEO content task; previously 6 legal pages + /employers shared a single generic title — now each has its own
