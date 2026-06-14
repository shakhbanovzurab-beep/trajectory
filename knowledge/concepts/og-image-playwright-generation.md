---
title: "OG-Image Generation via Playwright Headless Chromium"
aliases: [og-banner-playwright, generate-og-image-mjs, deterministic-og-render, 1200x630-banner, og-image-script]
tags: [seo, frontend, og, playwright, build-tools, scripting, assets]
sources:
  - "daily/2026-06-14.md"
created: 2026-06-14
updated: 2026-06-14
---

# OG-Image Generation via Playwright Headless Chromium

The Trajectory landing OG/Twitter card was generated as a real 1200×630 PNG via a deterministic Node script (`frontend/scripts/generate-og-image.mjs`) that renders an HTML template in headless Chromium and screenshots the viewport. The script was added on 2026-06-14 (commit `61c48a5`) after the brand-voice rewrite in commit `2a4f02a` left `og:image` pointing at a non-existent asset. Playwright was chosen over AI image generators because a text-heavy brand card needs pixel-exact typography control and reproducibility across rebuilds.

## Key Points

- Generator lives at `frontend/scripts/generate-og-image.mjs` — small Node script, runs in CI or on demand, outputs `frontend/public/og-image.png` directly
- Headless Chromium renders an inline HTML template with the brand title, tagline, and visual treatment; Playwright `page.screenshot({ clip: { width: 1200, height: 630 } })` captures the OG-spec viewport
- **No network dependencies**: removed Google Fonts after the sandbox blocked external fetches; uses a system bold-sans with full Cyrillic coverage instead
- **Playwright chromium version pinning pitfall**: the project's Playwright version expected chromium build `1217`, but the local cache had `1223` — fix is to pass `executablePath` explicitly to the downloaded chromium binary instead of relying on Playwright's auto-resolve
- Deterministic: same script run today and a month from now produces a pixel-identical PNG, so the asset can be regenerated cleanly if the brand voice or wordmark changes

## Details

The OG-image asset has a hard dimensional contract — 1200×630 px for Facebook/VK/Telegram large-card previews, 1200×600 for Twitter `summary_large_image`. The image is referenced in the `<meta property="og:image">` and `<meta name="twitter:image">` tags from the [[concepts/landing-seo-brand-voice]] rewrite. Without the file actually existing at `/og-image.png`, every share on Telegram/WhatsApp/VK rendered a bare link card without preview, which was the outstanding gap noted at the end of the 01:06 session that day.

The decision tree for *how* to generate it was short. AI image generators (DALL-E, Gemini banana) produce visually rich images but are non-deterministic — two runs of the same prompt produce different bytes, the text rendering is unreliable for Cyrillic and exact brand fonts, and the asset can't be regenerated cleanly if the wordmark changes. A static PNG checked into git would work but couples brand updates to manual graphics work. The Playwright headless-render path threads both: an HTML template is the source of truth, the rendered PNG is the build artifact, and any change to the brand voice (e.g., a new tagline) is a one-line edit + script re-run rather than a redesign cycle.

Two practical traps surfaced during implementation. The first was Google Fonts: the original template loaded a webfont via `<link>` in the template HTML, but the build sandbox doesn't have egress and Playwright's chromium hung on the font fetch. Replacing the webfont with a system bold-sans (Cyrillic-capable, e.g., `system-ui, -apple-system, "PT Sans", sans-serif`) eliminated the network dependency without visibly degrading the card. The second was Playwright's chromium binary versioning: the `playwright` npm package pins a specific chromium build number and refuses to launch against a different one. Running `npx playwright install chromium` had landed build `1223` in the cache, but the installed `playwright` version expected `1217`. The cleanest fix was to pass `executablePath` directly to `chromium.launch({ executablePath: '/root/.cache/ms-playwright/chromium-1223/chrome-linux/chrome' })`, bypassing the version-check entirely. The alternative — downgrading either the package or the chromium binary — would have rippled into other Playwright usage in the project.

## Related Concepts

- [[concepts/landing-seo-brand-voice]] — The brand-voice rewrite that left `og:image` pointing at a missing asset; this script is the immediate follow-up that filled the gap
- [[concepts/seo-safe-tier-deployment]] — Same SEO sprint; the OG image is the kind of artifact that should ship only once it actually exists, matching the safe-tier deployment principle
- [[concepts/yandex-metrika-csp-loader-pattern]] — Another «move third-party concerns onto our own origin / our own build» pattern from the same broader SEO/security family

## Sources

- [[daily/2026-06-14.md]] — Session (08:54): OG-banner 1200×630 generated via `frontend/scripts/generate-og-image.mjs` using Playwright headless chromium; commit `61c48a5` shipped both the script and the rendered PNG; Google Fonts dependency removed because build sandbox has no network; Playwright chromium version mismatch (package wants 1217, cache has 1223) worked around by passing `executablePath` to the downloaded binary
