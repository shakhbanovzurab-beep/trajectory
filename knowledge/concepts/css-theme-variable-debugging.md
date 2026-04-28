---
title: "CSS Theme Variable Debugging"
aliases: [theme-variable-pitfall, isown-theming-bug, waveform-visibility]
tags: [css, theming, debugging, frontend]
sources:
  - "daily/2026-04-15.md"
  - "daily/2026-04-22.md"
created: 2026-04-15
updated: 2026-04-22
---

# CSS Theme Variable Debugging

CSS custom properties (variables) like `--primary` can have vastly different lightness values between light and dark themes. In Trajectory's dark theme, `--primary: 0 0% 98%` is nearly white, while in the light theme it is dark. This divergence means a color that is visible on one theme's background can be invisible on another, and the debugging difficulty compounds when a component renders differently based on context (e.g., own vs. non-own messages).

## Key Points

- Trajectory audio waveform bars were invisible on own messages in dark theme because `bg-primary` (the message background) was nearly white (`--primary: 0 0% 98%`), and the bar color was also white-ish
- Multiple hardcoded color attempts failed (`hsl(var(--muted-foreground))`, `rgb(113 113 122 / 0.8)`, `#52525b`, `#1f2937`) because the developer was editing the wrong element — non-own bars instead of own-message bars
- The root cause was not the color value but the component context: the `isOwn=true` code path applied a different background, making the chosen bar color invisible
- Final fix: theme-aware CSS variables — `hsl(var(--primary-foreground))` for own-message bars, `hsl(var(--muted-foreground))` for non-own bars — adapts automatically to any theme
- General debugging lesson: when a visual fix "should work" but doesn't, verify you're editing the correct element in the correct rendering context before trying more color values

## Details

The Trajectory chat UI renders message bubbles with different backgrounds depending on whether the message belongs to the current user (`isOwn=true`, using `bg-primary`) or another user. Audio messages include animated waveform bars rendered as small `<div>` elements with a background color. The bug manifested as invisible waveform bars, but only on own messages in the dark theme.

The debugging process went through several iterations of changing the bar color, each time confirming that the color should be visible against a typical dark background. The error was that the developer was modifying the bars for non-own messages (which rendered correctly) rather than the own-message variant. The own-message bars sat on `bg-primary`, which in Trajectory's dark theme resolves to `hsl(0, 0%, 98%)` — nearly pure white. Any light or semi-transparent color was invisible against this background. The user correctly identified that browser cache was not the issue; the actual problem was that the wrong CSS rule was being modified.

The solution uses CSS custom properties that are semantically tied to their context: `hsl(var(--primary-foreground))` is always the contrasting color for `bg-primary` backgrounds (own messages), and `hsl(var(--muted-foreground))` provides adequate contrast for the default message background (non-own messages). This approach is resilient to theme changes because the variable values are defined per-theme, ensuring automatic contrast adaptation. Hardcoded hex/rgb values would require manual verification against every theme variant and are fragile to future theme modifications.

## General Pattern: Theme-Agnostic Styling

The principle established by the waveform fix generalizes beyond message bubbles. On 2026-04-22, the LMS bookmark icon was found using hardcoded `bg-[#1a1a1c]` — a color that only works on dark backgrounds. The fix followed the same pattern: replace the hardcoded value with theme-aware utilities `bg-card text-foreground`, which automatically adapts to any theme. The rule of thumb: `bg-card text-foreground` is the correct theme-agnostic pattern for icon buttons and interactive elements, not `bg-[#hex]` with `text-muted-foreground`.

## Related Concepts

- [[concepts/react-doctor-lint-patterns]] - The same session that fixed the waveform bug also restored react-doctor 100/100 score
- [[concepts/component-extraction-closure-pitfalls]] - Another case where debugging required understanding which code path was actually executing, not just the value being set
- [[concepts/lms-step-component-architecture]] - The LMS rewrite where the bookmark icon theming pattern was applied

## Sources

- [[daily/2026-04-15.md]] - Session (12:31): Audio waveform bars invisible on own messages in dark theme; multiple color attempts failed because wrong element was being edited; resolved with theme-aware CSS variables
- [[daily/2026-04-22.md]] - Session (21:35): Bookmark icon changed from hardcoded `bg-[#1a1a1c]` to theme-aware `bg-card text-foreground`; confirmed as the correct pattern for icon buttons
