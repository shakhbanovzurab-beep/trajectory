---
title: "Vacancy SSR Bot-Snapshot Plan — Extend /meeting/ Pattern to /vacancy/:id"
aliases: [vacancy-ssr, bot-snapshot-vacancy, jobposting-jsonld, nginx-bot-snapshot, vacancy-seo-plan]
tags: [seo, backend, nginx, vacancy, ssr, jsonld, jobposting, plan]
sources:
  - "daily/2026-06-14.md"
created: 2026-06-14
updated: 2026-06-14
---

# Vacancy SSR Bot-Snapshot Plan — Extend /meeting/ Pattern to /vacancy/:id

Trajectory's nginx config already has a bot-snapshot mechanism at `nginx.conf:141` for `/meeting/` URLs: when the User-Agent matches a known crawler, nginx serves a pre-rendered HTML snapshot instead of the SPA shell. The planned vacancy SEO work extends the same pattern to `/vacancy/:id`, pairing each crawler-served snapshot with a `JobPosting` JSON-LD block and dynamic `<title>` / `<meta description>` derived from the vacancy record. This is the structural fix for the duplicate-content / soft-404 problem on vacancy pages (all vacancy URLs currently share the same title and canonical → main, see [[concepts/landing-seo-brand-voice]]) — it gives crawlers indexable per-vacancy content without forcing the human-facing flow off the SPA.

## Key Points

- Existing pattern: `nginx.conf:141` does User-Agent matching for `/meeting/` URLs and serves a pre-rendered snapshot to crawlers; humans get the SPA shell as usual — the proxy decides based on UA, not URL
- Extension: replicate the location block for `/vacancy/:id`, route bots to a FastAPI endpoint that renders a minimal HTML page with vacancy title, description, salary, location, and embedded `JobPosting` JSON-LD
- `JobPosting` is the schema.org type Google specifically promotes via Google for Jobs — having it valid on every vacancy is the prerequisite for vacancy rich results
- Dynamic per-vacancy `<title>`, `<meta description>`, and `<link rel="canonical">` (pointing at the same vacancy URL, not the homepage) eliminate the current soft-404 / duplicate-content problem
- Sitemap-vacancies.xml gets generated from the DB, refreshed on a schedule, and IndexNow-pinged every ~6 hours to push fresh URLs to Yandex / Bing without waiting for the next crawl
- Out of scope for this article but tracked: submission to Яндекс.Талант (job-board ingestion) and the 8-hub `/napravleniya/{slug}` ItemList+FAQ pages that surface vacancies by строительное направление

## Details

The bot-snapshot pattern sidesteps the trade-off between "build a real SSR pipeline" and "leave SEO broken on JS-rendered routes." Real isomorphic SSR for the whole SPA is a large refactor — moving the React tree into a Node renderer, dealing with auth context, with WebSocket hooks, with lazy-loaded routes — and most of that complexity exists to serve *humans*, who already get a working app from the SPA shell. The bot-snapshot pattern instead inserts an nginx-level split: User-Agent matches a crawler list → proxy to a FastAPI endpoint that renders just the SEO-relevant HTML; otherwise → serve the SPA shell unchanged. This concentrates the SSR cost on the small subset of traffic that actually needs server-rendered HTML, and the FastAPI side gets to be a thin template renderer rather than a React-renderer.

For `/vacancy/:id` specifically, the snapshot endpoint receives the vacancy ID from the path, loads the vacancy record from the DB, and emits a small HTML document. The `<head>` carries dynamic per-vacancy metadata: `<title>` derived from the vacancy title plus brand suffix, `<meta name="description">` from the vacancy summary, `<link rel="canonical" href="https://x-trajectory.ru/vacancy/{id}">` (this is the critical bit — pointing at the vacancy URL itself, not the homepage, so each vacancy stops being a duplicate-content variant of the landing), OG tags using either a generic vacancy OG image or a programmatically generated one, and a `<script type="application/ld+json">` block with a `JobPosting` schema.org record. The `<body>` carries enough textual content (title, description, requirements, salary range, location, employer name) that the crawler has real content to index — the visual styling does not need to match the SPA, because no human sees this page.

The `JobPosting` schema.org record is the half that unlocks Google for Jobs and Яндекс.Талант rich results. Required fields are `title`, `description`, `datePosted`, `hiringOrganization`, `jobLocation`; conditionally important fields include `baseSalary`, `employmentType`, `validThrough`. Most of these map directly to vacancy DB columns; the few that don't can be derived (`datePosted` from `created_at`, `hiringOrganization` from the employer FK). Once the JSON-LD validates in Google's Rich Results Test, vacancies become eligible for the dedicated jobs carousel in Google search results. The sitemap-vacancies.xml + IndexNow ping ensures Yandex / Bing learn about new vacancies within hours rather than waiting for the next discovery crawl, which matters more for vacancies than for static content because vacancy lifetimes are measured in weeks.

## Related Concepts

- [[concepts/landing-seo-brand-voice]] — Diagnoses the brand-voice / metadata side of the same SEO problem (landing + SPA shell unified to «первый шаг в профессию»); vacancy SSR is the structural counterpart that fixes the per-URL duplicate-content side
- [[concepts/seo-safe-tier-deployment]] — The held-back sitemap-vacancies.xml in `seo/` is waiting for this work to ship; once SSR + JobPosting + dynamic meta are live, the staged sitemap can be activated and IndexNow can ping fresh URLs
- [[concepts/trajectory-construction-channels-migration]] — The 8 `/napravleniya/{slug}` hub pages mentioned in the 60-day plan correspond to the same строительные направления channels; vacancy taxonomy and channel taxonomy should share slugs
- [[concepts/trajectory-security-audit]] — Bot-snapshot endpoint must honor the existing CSP and not introduce new inline-script blocks; same constraint as [[concepts/yandex-metrika-csp-loader-pattern]]

## Sources

- [[daily/2026-06-14.md]] — Session (01:06): SEO audit follow-up identified existing nginx bot-snapshot pattern at `nginx.conf:141` for `/meeting/` URLs; planned extension to `/vacancy/:id` with FastAPI endpoint serving dynamic per-vacancy `<title>`, description, canonical, and `JobPosting` JSON-LD; companion work in 60-day window includes 8 hub pages `/napravleniya/{slug}` with ItemList+FAQ, sitemap-vacancies.xml generated from DB with IndexNow ping every 6h, submission to Яндекс.Талант; this work was deprioritized below landing-page fix because it's multi-day backend work vs hours of editorial work on the landing
