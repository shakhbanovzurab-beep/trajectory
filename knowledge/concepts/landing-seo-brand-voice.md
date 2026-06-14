---
title: "Landing & SPA Shell SEO Brand-Voice Alignment"
aliases: [pervyj-shag-v-professiyu, landing-metadata-rewrite, og-twitter-canonical-hreflang, construction-specialization-keywords]
tags: [seo, frontend, landing, metadata, branding, og, hreflang]
sources:
  - "daily/2026-06-14.md"
created: 2026-06-14
updated: 2026-06-14
---

# Landing & SPA Shell SEO Brand-Voice Alignment

On 2026-06-14 (commit `2a4f02a`, follow-up `61c48a5`) the landing page (`landing/index.html`) and the SPA shell (`frontend/index.html`) were rewritten so both surfaces present the **same** brand description to search engines, social previews, and LLM crawlers. The unified voice is «Траектория — первый шаг в профессию для студентов строительных специальностей», explicitly naming the target specializations (ПГС, BIM, проектирование, геодезия, сметное дело) instead of the prior generic «AI-EdTech» / «RAG-знания» phrasing that confused crawlers about what the product actually is.

## Key Points

- Unified `title` across both files leads with «первый шаг в профессию» — the product's actual value prop, not internal jargon (RAG, EdTech, AI-platform)
- `description` enumerates real construction specializations (ПГС, BIM, проектирование, геодезия, сметное дело) — long-tail queries students actually search for
- Added previously-missing meta: `canonical` (prevents `?utm_*` duplicate counting), `hreflang` ru/en/x-default, Open Graph (FB/VK/Telegram), Twitter Cards (`summary_large_image`), `theme-color`, `author`, `geo.region=RU`
- Landing title length ~78 chars — fits SERP without truncation
- **Update 2026-06-14 (commit `61c48a5`)**: the `/og-image.png` gap was closed — a deterministic 1200×630 banner is now generated via Playwright headless Chromium (see [[concepts/og-image-playwright-generation]]); per-page `useSeoMeta` was also added to `/employers` and the six `/legal/*` pages so each gets its own title/description instead of inheriting the SPA shell's default

## Details

Before the rewrite, the landing page and the SPA shell carried **different** brand descriptions — landing emphasized «RAG-знания», SPA said «связывает студентов с работодателями». A crawler hitting both surfaces saw two different products, and an LLM building a summary citation from either page would produce inconsistent claims about what Trajectory is. The fix collapses both to a single voice that mirrors the product's actual positioning per the [Trajectory construction domain](trajectory-construction-domain.md) memory: the live product targets construction students specifically; AI/RAG/job-market terminology is legacy Datrix framing that no longer matches the product.

The construction-specialization enumeration in `description` does double duty. For traditional SEO it captures long-tail queries like «стажировка для студента ПГС» or «работа BIM-моделировщик студент» — phrases real users type into search. For LLM citations it gives Perplexity/ChatGPT a concrete factual claim to ground answers in («Траектория подбирает работу для студентов ПГС, BIM, проектирования, геодезии и сметного дела») instead of generic «AI platform» phrasing that LLMs deprioritize because it could describe anything. The «бесплатно для студентов» tail removes the friction question from the SERP snippet itself.

The structural metadata additions (`canonical`, `hreflang`, OG, Twitter) close gaps the prior pages had simply omitted. Without `canonical`, every UTM-tagged share URL counted as a duplicate of the homepage and split ranking signal. Without `hreflang`, the `?lang=en` variant the SPA already supports was invisible to search engines as a separate language version. Without OG/Twitter, Telegram and VK shares produced bare link cards. None of these are individually high-impact but they are zero-cost to add and they remove silent SEO drag. The one remaining gap is the `og-image.png` file itself — the meta tags now point at it but the asset doesn't exist, so social previews still render without an image. This is the immediate next task.

## Related Concepts

- [[concepts/seo-safe-tier-deployment]] — The cautious-shipping pattern that the same session applied to robots/sitemap; this article is the content half of that same SEO push
- [[concepts/trajectory-construction-channels-migration]] — The same domain-positioning shift (Trajectory = construction students, not generic AI/DS platform) that drove the channel-slug retirement is what the brand voice in the metadata now reflects
- [[concepts/trajectory-security-audit]] — The CSP header from the audit affects how third-party preview crawlers fetch the page; metadata changes do not need CSP changes because all the new tags are inert `<meta>` declarations

## Sources

- [[daily/2026-06-14.md]] — Session (01:06): Landing `<head>` and SPA shell `<head>` rewritten in commit `2a4f02a`; title leads with «первый шаг в профессию»; description enumerates ПГС/BIM/проектирование/геодезия/сметное дело; added canonical, hreflang ru/en/x-default, OG, Twitter Cards, theme-color, geo.region
- [[daily/2026-06-14.md]] — Session (08:54): `/og-image.png` gap closed via Playwright-generated 1200×630 banner (commit `61c48a5`); per-page `useSeoMeta` added to `/employers` and the six `/legal/*` pages so each has its own title/description instead of sharing one generic title
