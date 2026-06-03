---
title: "Masonry Card Layout for Dense Profile Pages"
aliases: [columns-break-inside-avoid, masonry-grid-profile, profile-density-rework, max-w-6xl-masonry]
tags: [frontend, css, layout, ux, density, patterns, tailwind]
sources:
  - "daily/2026-06-02.md"
created: 2026-06-03
updated: 2026-06-03
---

# Masonry Card Layout for Dense Profile Pages

Detail pages that aggregate many small, variable-height information cards (a student internship profile, a candidate dossier, a job summary) waste screen real estate when forced into a single narrow column with `max-w-2xl` or `max-w-3xl`. The denser, adaptive alternative is a CSS-columns masonry: a wider container (`max-w-6xl`) plus `columns-1 sm:columns-2 xl:columns-3` with `break-inside-avoid` on each card. Variable-height cards pack across columns without manual row balancing, and the column count scales with viewport so mobile stays single-column. Applied to `InternshipStudentDetail.tsx` on 2026-06-02 (commits `4657255` / `a6d1615`).

## Key Points

- Container width: `max-w-6xl` instead of a narrow centered column — full-screen-width on laptops, capped before becoming uncomfortable on very wide monitors
- Masonry: `columns-1 sm:columns-2 xl:columns-3` (Tailwind CSS-columns utility) — pure CSS, no JS masonry library, no manual grid placement
- `break-inside-avoid` on each card prevents a card from being split across two columns mid-content
- Density win: consolidate clusters of single-fact cards (e.g., шесть параметров практики — цель, продолжение, загрузка, ожидания, командировки, ноутбук) into one card with a `label → value` definition list
- Header collapses into a single row when wide enough: identity on the left, primary action(s) on the right, stacking vertically on narrow screens

## Details

The default React-app instinct for a "profile page" is a vertically stacked single column at a readable width — `max-w-2xl mx-auto` plus a series of `<Card>` blocks. This is correct for prose-heavy reading (where line length matters), but actively bad for fact-heavy dashboards: most cards are short, the right side of the viewport is blank, and the user has to scroll past a long sparse list to find the field they want. The masonry approach swaps the optimization target — readability of long text → information density per screen.

`break-inside-avoid` is the keystone of the CSS-columns approach. Without it, a card whose content runs longer than the remaining column height can be split, with the bottom half flowing into the next column — visually catastrophic for cards. Tailwind exposes this as a utility on each card child, not on the container. The container only declares the column count; each child opts in to atomicity. The result is that the column algorithm treats each card as an indivisible block and distributes blocks across columns to minimize the tallest column's height — i.e., true masonry behavior without JavaScript.

The other half of the density gain is editorial, not layout: clusters of one-line-fact cards collapse into a single card with a definition list. Six "Параметры практики" cards (цель, продолжение, загрузка, ожидания по оплате, командировки, ноутбук) became one card with a `<dl>`. This costs nothing in expressiveness (each fact is still labeled and selectable) and dramatically reduces vertical fragmentation. The general rule: when several adjacent cards have one short value each and a shared semantic theme, they want to be one card with a list, not N cards.

The masonry layout pairs naturally with a denser header. The header used to be a vertically stacked block (name → university → program → match badge → action button on its own row). Compressing it to one flex row — identity left, badge + button right, with `max-sm:flex-1` to make the button full-width on mobile — reclaims a screen of vertical space immediately. On mobile the row breaks naturally; on desktop it fits in one strip.

## Related Concepts

- [[concepts/mobile-layout-double-padding-pitfall]] — Discovered while reworking the same page; the layout wrapper was already applying `p-4 md:p-6 pb-20` so the page's own padding had to be removed to avoid doubling
- [[concepts/lms-step-component-architecture]] — Another case of differentiated max-widths (1200px for code/data steps vs 720px for reading); both use width as a density lever per content type
- [[concepts/employer-mobile-header-pattern]] — Same employer surface; both changes push employer-side UX toward consistency and density

## Sources

- [[daily/2026-06-02.md]] — Session (14:43): `InternshipStudentDetail.tsx` rework — `max-w-6xl` container, `columns-1 sm:columns-2 xl:columns-3` masonry with `break-inside-avoid` on cards, six single-fact cards collapsed into one "Параметры практики" card with a `<dl>`, header compressed into a single row with MatchBadge + invite button on the right (button `max-sm:flex-1` on mobile); commits `4657255` and `a6d1615`
