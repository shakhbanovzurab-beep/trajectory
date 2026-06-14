---
title: "SEO Safe-Tier Artifact Deployment Pattern"
aliases: [safe-tier-seo, sitemap-placeholder-hold-back, flat-sitemap-real-urls-only, robots-private-routes-closed, seo-artifact-staging]
tags: [seo, deployment, indexing, robots, sitemap, llms-txt, patterns]
sources:
  - "daily/2026-06-14.md"
created: 2026-06-14
updated: 2026-06-14
---

# SEO Safe-Tier Artifact Deployment Pattern

When shipping a batch of generated SEO artifacts (robots.txt, sitemap.xml, sitemap index, llms.txt variants, structured-data files), only deploy the subset that has been validated against the **currently-existing** site structure. Hold back any artifact that references URLs that don't yet exist on prod — placeholder URLs in a live sitemap actively waste crawl budget and can trigger soft-404 / duplicate-content penalties. On 2026-06-14 (commit `499c363`) this rule was applied: a flat sitemap listing only real public URLs shipped, while the multi-level sitemap index with placeholder children was staged in the `seo/` directory but not exposed via robots.txt.

## Key Points

- **Ship only**: robots.txt (with private routes closed), flat `sitemap.xml` containing real URLs only, `llms-full.txt` and `llms-index.txt` for AI crawlers
- **Hold back**: sitemap index files whose child sitemaps reference URLs not yet rendered server-side (vacancy lists, hub pages, location pages)
- robots.txt actively closes auth-gated routes (`/messages`, `/profile`, `/settings`, `/employer/*`) and explicitly allows AI bots (GPTBot, ClaudeBot, PerplexityBot, Google-Extended)
- Previous sitemap.xml listed `/dashboard`, `/chat`, `/analytics` — all auth-redirect routes that wasted crawl budget sending bots to login pages
- Vacancy pages (`/vacancy/:id`) are CSR-only with shared title + canonical pointing at homepage → soft-404/duplicate risk; deliberately excluded from the shipped sitemap until SSR bot-snapshot pattern (already used for `/meeting/` in nginx.conf:141) is extended to `/vacancy/:id`

## Details

The default instinct when generating an SEO audit deliverable is to ship everything that was produced — index sitemaps, multi-level sitemaps for vacancies and hub pages, structured-data templates, etc. This treats the audit as a one-shot drop and trusts that crawlers will figure out the gaps. In practice the opposite is true: search engines treat URLs listed in a sitemap as **claims** that those URLs exist and serve unique content. Listing a URL that returns a soft-404 (CSR shell with no real content), or that has the same `<title>` and `canonical` as another listed URL, signals to the crawler that the site doesn't know what it's publishing. Crawl budget gets spent on the placeholder URLs instead of the pages that actually work, and ranking signal is split across duplicates instead of consolidated on the real page.

The safe-tier rule is therefore: a sitemap entry is a **commitment**, not a hint. If the URL doesn't yet render server-rendered content with distinct meta and a self-referential canonical, it doesn't go in the live sitemap. On 2026-06-14 this meant the flat sitemap shipped with only four entries — главная, `/employers`, login, legal — because those were the only routes that satisfied the rule. Vacancy URLs were excluded because `/vacancy/:id` is currently CSR-only: all instances share the same title, and the canonical points back at the homepage, which means the entire vacancy catalogue would look like one duplicated page to Google. The sitemap index with placeholder child sitemaps for vacancies and hub pages was staged in the `seo/` directory for reference but not exposed.

robots.txt got the complementary treatment: aggressively close anything that requires auth (`/messages`, `/profile`, `/settings`, `/employer/*`) to keep crawlers from following internal links into login redirects, and explicitly allow modern AI crawlers (GPTBot, ClaudeBot, PerplexityBot, Google-Extended) since the LLM-citation surface is part of the GEO strategy. The llms-full.txt and llms-index.txt files were judged safe to ship because they describe **what Trajectory is** to LLMs, not what URLs exist — they don't make crawlable claims about specific pages and so don't carry the same placeholder risk as a sitemap.

The natural follow-up work is to do the engineering needed to make the held-back artifacts shippable: extend the nginx bot-snapshot pattern from `/meeting/` to `/vacancy/:id` so vacancy pages have real server-rendered HTML with `JobPosting` JSON-LD, generate `sitemap-vacancies.xml` from the DB with IndexNow ping every 6h, and build 8 hub pages at `/napravleniya/{slug}` with ItemList + FAQ structured data. Once those exist, the previously-held-back sitemap index can be promoted to the live tier.

## Related Concepts

- [[concepts/landing-seo-brand-voice]] — The content-side companion of the same SEO push; metadata rewrite shipped alongside the safe-tier artifacts in adjacent commits
- [[concepts/trajectory-construction-channels-migration]] — Same domain-positioning shift; the held-back hub-page sitemap targets `/napravleniya/{slug}` URLs that mirror the new construction-direction channel taxonomy
- [[concepts/trajectory-roadmap-feature]] — Another case where the immediate ship was the safe subset and broader scope was deferred for follow-up; same instinct applied here

## Sources

- [[daily/2026-06-14.md]] — Session (01:06): Commit `499c363` shipped robots.txt (private routes closed, AI bots explicitly allowed), flat `sitemap.xml` with real URLs only (главная, /employers, login, legal), `llms-full.txt` and `llms-index.txt`; held back sitemap index whose children referenced placeholder URLs for vacancies and hub pages; rationale: prior sitemap.xml listed auth-gated routes like `/dashboard`/`/chat`/`/analytics` that wasted crawl budget; vacancy pages excluded because CSR-only with shared title + canonical→homepage = soft-404/duplicate risk; bot-snapshot pattern already exists at `nginx.conf:141` for `/meeting/` and is the model for extending to `/vacancy/:id`
