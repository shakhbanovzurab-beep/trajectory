---
title: "Mobile Layout Double-Padding Pitfall"
aliases: [employer-layout-padding, double-padding-mobile, pb-20-fixed-nav, min-h-screen-redundant]
tags: [frontend, layout, mobile, css, debugging, tailwind, patterns]
sources:
  - "daily/2026-06-02.md"
created: 2026-06-03
updated: 2026-06-03
---

# Mobile Layout Double-Padding Pitfall

Pages rendered inside `EmployerLayout` (or any layout component that already wraps content in `<main className="p-4 md:p-6 pb-20 lg:pb-4">`) must not add their own `min-h-screen` + outer `px/py` wrapper. Doing so doubles the horizontal gutter on mobile and inflates the vertical height — the page looks "off" without a single obviously wrong rule because both layers individually look reasonable. The fix is to delete the inner wrapper: the layout's `pb-20` already reserves space for the fixed bottom mobile nav, and the layout's `p-4 md:p-6` already provides the gutters.

## Key Points

- `EmployerLayout`'s `<main>` already applies `p-4 md:p-6 pb-20 lg:pb-4` — pages should treat that as their padding contract, not re-apply their own
- `pb-20` is specifically there to clear the fixed bottom mobile nav (`MobileMenu` / `EmployerMobileMenu`); a page adding `min-h-screen` is fighting for the same space
- Symptom: mobile shows ~32px gutters where the design calls for ~16px, and the page's last card sits noticeably above the bottom edge instead of flush against the nav
- Diagnostic: open DevTools, inspect the outermost element the page renders — if it has its own padding *and* sits inside a `<main>` that already has padding, that's the bug
- When deleting a wrapper `<div>`, rebalance the closing `</div>` count at the bottom of the JSX — an orphan close is a common follow-up bug

## Details

The bug is a layering issue, not a CSS rule issue. Each individual style (`p-4` on the layout, `px-4 py-6` on the page) is reasonable in isolation. The problem appears only because both are applied to the same content tree, and CSS padding composes additively across parent and child wrappers. On mobile widths the doubling is visually obvious (gutters that look "too far in"), on tablet it shows up as cards floating inside a too-narrow column inside a wide page, and on desktop it is masked by the larger viewport. The asymmetry across breakpoints is one reason the bug survives initial implementation — the developer testing on a laptop screen doesn't see it.

The right mental model: a layout component is a *padding contract*. The layout commits to a specific inset (`p-4 md:p-6`) and a specific bottom reserve (`pb-20 lg:pb-4` to clear the fixed mobile nav, normal padding on desktop where the nav is a sidebar). Pages should treat the inside of `<main>` as their canvas — no `min-h-screen`, no outer `px/py`, no bottom padding for the nav. If a page needs to do something different, it should do so *additionally* (e.g., a hero section that goes edge-to-edge with `-mx-4 md:-mx-6`), not by ignoring the layout's contract.

There is a small but recurring follow-up trap: when removing the outer wrapper `<div>`, the closing `</div>` at the bottom of the JSX has to go with it. JSX closing tags far from their opening tag are easy to miscount, and an orphan close compiles fine (the JSX is still well-formed) but renders an empty extra element. The safer pattern is to delete the wrapper's opening and closing in the same edit, and to grep-verify the open/close balance afterwards.

A related observation from the 2026-06-02 rework: a `titleOverride` prop on the page existed only as a workaround for the wrapper structure (the wrapper hid the layout's title slot, so the page passed the title around it). Once the wrapper was deleted, the override was no longer needed and was removed — a small example of how layout hacks accrete props that vanish once the underlying mismatch is fixed.

## Related Concepts

- [[concepts/masonry-card-layout]] — Discovered during the same `InternshipStudentDetail.tsx` rework; both changes had to land together for the page to look right on mobile
- [[concepts/employer-mobile-header-pattern]] — Same `EmployerLayout` chrome; the fixed bottom mobile nav whose space `pb-20` reserves is the same component pattern documented there
- [[concepts/react-doctor-lint-patterns]] — Orphaned closing tags after a wrapper removal are the same family as orphaned imports after a menu-entry removal — both are cleanup-after-deletion bugs

## Sources

- [[daily/2026-06-02.md]] — Session (14:43): `InternshipStudentDetail.tsx` was double-padding on mobile because the page added `min-h-screen` + `px/py` on top of `EmployerLayout`'s `<main className="p-4 md:p-6 pb-20 lg:pb-4">`; removing the inner wrapper fixed the doubled gutters and extra height; an orphan `</div>` was left behind by the wrapper removal and had to be rebalanced; `titleOverride` workaround removed once the wrapper was gone
