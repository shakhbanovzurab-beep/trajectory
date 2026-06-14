---
title: "SEO Semantic-Core Fork — Landing-Only vs Public Content Layer"
aliases: [semantic-core-fork, landing-only-vs-content-layer, seo-strategy-decision, 5-intent-clusters, content-layer-tradeoff, indexnow-zero-value]
tags: [seo, strategy, planning, project, indexing-policy, decisions, content]
sources:
  - "daily/2026-06-14.md"
created: 2026-06-14
updated: 2026-06-14
---

# SEO Semantic-Core Fork — Landing-Only vs Public Content Layer

The Trajectory SEO scope is currently constrained by the [[concepts/seo-indexing-policy]] choice that closes the entire platform (vacancies, dashboards, messaging) to crawlers. As of 2026-06-14 only the landing page is publicly indexable, which caps the addressable semantic core at roughly 5–10 % of the niche — one head-query lands a head-page, that's the entire SEO surface. The 08:54 session surfaced a strategic fork: stay with the landing-only architecture and accept the ceiling, or open a public **content layer** (~12–15 pages of guides, salary analytics, rewritten `/employers`) that captures informational and B2B intent without exposing private vacancies. The decision is pending and gates IndexNow setup, schema work, and the broader content roadmap.

## Key Points

- **Five intent clusters mapped** for the construction-student career niche:
  - **A. Branded** — «траектория», «x-trajectory» — already captured by landing
  - **B. Transactional student** — «работа студент ПГС», «стажировка BIM-моделировщик» — currently invisible because `/vacancy/*` is `noindex`
  - **C. Informational «who/how»** — «как стать сметчиком», «зарплата геодезиста студента» — no page exists to capture
  - **D. B2B employer** — «нанять стажёра ПГС», «студенты строительных вузов работа» — `/employers` exists but legacy Datrix DS content ([[concepts/employers-page-legacy-datrix]])
  - **E. Universities/career centers** — «партнёрство с вузами», «карьерный центр строительный» — no page
- **Variant 1 (landing-only)** = ceiling at ~5–10 % of niche; head query only; preserves strict no-platform-indexing posture; zero new content surface to maintain
- **Variant 2 (public content layer)** = ~12–15 pages covering Cluster C + D + E (guides at `/professii/{slug}`, salary analytics, rewritten `/employers`, university partnerships); does not expose private vacancies; needs editorial cadence
- **IndexNow protocol value is currently ~0** — IndexNow only matters when there is fresh, frequently-changing public content to push to Yandex/Bing. With 9 mostly-static public pages, there is nothing for the protocol to ping; the protocol's setup cost (key file, ping script) is not worth it under Variant 1, becomes meaningful only under Variant 2
- Decision is owed to the user; technical follow-ups (8 hub pages `/napravleniya/{slug}`, sitemap-vacancies via SSR bot-snapshot, IndexNow ping every 6h) all assume some version of Variant 2

## Details

The shape of the fork is asymmetric in effort and reversibility. Variant 1 is the current state — it costs nothing, requires no editorial process, and the niche ceiling is the cost. Variant 2 is the larger commitment: ~12–15 pages of content that have to be written *correctly* (educational tone, evidence-cited, no Datrix DS residue, aligned with [[concepts/landing-seo-brand-voice]]'s construction voice), structured with proper schema (Article / FAQPage / HowTo / SalaryEstimate), and maintained as the labor market shifts. Done well, Variant 2 captures Cluster C (informational) and Cluster E (B2B/universities) without ever exposing the private vacancy stream — students and employers find Trajectory through guides and analytics, then enter the auth-gated product. Done poorly, Variant 2 produces thin content that wastes crawl budget and dilutes the landing's ranking signal.

The IndexNow observation is the diagnostic that made the fork unavoidable. IndexNow is the "push-to-index" protocol that Yandex and Bing both support (Google does not), letting a site ping search engines the instant a new URL is created or updated. Its value is proportional to the rate of new public URLs: a high-volume publisher with hourly posts benefits enormously, a static-content marketing site benefits zero. Under Variant 1, Trajectory's public surface is 9 essentially-static pages (landing, /employers, 6 legal, login) — there is nothing fresh to ping, and the protocol's setup is dead weight. Under Variant 2, the guides at `/professii/{slug}` and the salary analytics page become candidates for IndexNow pings, especially if salary data is refreshed quarterly. The protocol is the wrong question to ask first; it's a downstream consequence of the content-strategy decision.

The five intent clusters were derived from search-volume reasoning about what construction students actually type into Yandex/Google. Cluster B (transactional) is the largest in raw volume but is *structurally* blocked by the indexing policy — opening `/vacancy/*` to crawlers contradicts the [[concepts/multi-hr-side-jobs-boundary]] privacy posture and the [[concepts/trajectory-security-audit]] minimization principle, and even if opened, the [[concepts/vacancy-ssr-bot-snapshot-plan]] work is required first. Cluster A is already captured. So the realistic addressable surface for new SEO work is C + D + E, which is exactly what Variant 2 targets. The strategic question is whether those clusters are worth the editorial investment relative to the head-query traffic Variant 1 already captures.

## Related Concepts

- [[concepts/seo-indexing-policy]] — The base constraint: only landing is publicly indexable; everything else is `noindex`; this fork is about whether to expand the public surface within that constraint
- [[concepts/landing-seo-brand-voice]] — The brand voice that any content layer must adopt; «первый шаг в профессию» framing
- [[concepts/employers-page-legacy-datrix]] — `/employers` rewrite is Cluster D within Variant 2; either way the page needs new content
- [[concepts/vacancy-ssr-bot-snapshot-plan]] — Cluster B (transactional) is gated on this SSR work, regardless of which fork is chosen
- [[concepts/seo-safe-tier-deployment]] — Same cautious-shipping principle: ship a content layer only when each page is actually written and validated, not as a placeholder index

## Sources

- [[daily/2026-06-14.md]] — Session (08:54): Five intent clusters A–E mapped for construction-student career niche; landing-only ceiling diagnosed as ~5–10 % of niche; IndexNow assessed as ~0 value under current static-content posture; Variant 1 (stay landing-only) vs Variant 2 (~12–15 public content pages covering Clusters C+D+E without exposing private vacancies) presented to user; decision pending; all downstream work (8 hub pages, sitemap-vacancies, IndexNow setup) gated on this fork
