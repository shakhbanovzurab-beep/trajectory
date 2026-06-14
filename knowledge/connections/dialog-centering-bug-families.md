---
title: "Connection: Dialog Centering Bug Families"
connects:
  - "concepts/tailwind-v4-layer-cascade-pitfall"
  - "concepts/native-dialog-showmodal-centering"
  - "concepts/css-theme-variable-debugging"
sources:
  - "daily/2026-06-13.md"
  - "daily/2026-06-03.md"
created: 2026-06-13
updated: 2026-06-13
---

# Connection: Dialog Centering Bug Families

## The Connection

"My `<dialog>` is rendering off-center" is a single user-visible symptom with at least four distinct root causes on Trajectory's frontend, none of which is "the centering CSS is wrong." Each cause requires a different fix and looking at the wrong layer wastes hours. The four known families:

1. **Non-modal `<dialog open>` instead of `showModal()`** — the dialog is non-modal, sits in normal flow with user-agent margins, never enters the browser's top layer. Fix: `dialogRef.current.showModal()` from a `useEffect` ([[concepts/native-dialog-showmodal-centering]]).
2. **Unlayered CSS rule outranking Tailwind utilities** — a `dialog { position: static }` reset outside any `@layer` block beats `class="fixed"` in Tailwind v4's cascade. The dialog collapses to `position: static` and gets pulled into the parent's flex flow. Fix: move the reset into `@layer base` ([[concepts/tailwind-v4-layer-cascade-pitfall]]).
3. **`<div role="dialog">` workaround** — no top layer, no focus trap, manually-positioned with CSS that usually drifts as the page layout evolves. Fix: replace with a real `<dialog>` + `showModal()`.
4. **UA `height: fit-content` preventing `inset-0` from expanding** — the dialog uses correct `showModal()` and has `class="fixed inset-0 flex items-center justify-content"`, but the browser UA stylesheet sets `height: fit-content` on `<dialog>`. This means `inset-0` sets `top: 0; bottom: 0` but the actual height stays at content size, so the dialog renders flush to the top instead of centered. Fix: add `height: auto; inset: auto` to the `dialog` CSS reset inside `@layer base` so that `inset-0` can win on the height dimension too ([[concepts/tailwind-v4-layer-cascade-pitfall]]). This family is subtly different from family 2: the `position` is correct, but the `height` dimension defeats the centering math.

## Key Insight

The pattern that ties these together is the same as the [[concepts/css-theme-variable-debugging]] lesson: **a UI that "looks wrong" despite correct-seeming source code is almost always a wrong-primitive or wrong-context bug, not a wrong-value bug.** The instinct to tweak the centering CSS (`add display: flex`, `try margin: auto`, `try position: fixed; inset: 0`) treats the symptom — wherever the actual problem lives, the surface-level CSS will fight it and either lose (the rules don't apply) or produce a partially-fixed result that still looks subtly off. The diagnostic move in all four cases is the same: **open DevTools, look at the computed styles, find the rule that is actually winning, and trace it back to its source.** Only then is it visible whether the dialog is non-modal, whether an unlayered reset is overriding the utility, or whether the workaround `<div>` was missing a fundamental dialog primitive.

The Login.tsx OAuth-modal bug from 2026-06-13 is the clearest example of why surface-level fixes fail. The dialog *did* have `class="fixed inset-0 flex items-center justify-center"`. Inspecting source CSS would have shown nothing wrong. Only computed-style inspection revealed `position: static` overriding `position: fixed`, which then pointed at the unlayered `dialog{}` rule three files away in `index.css`. Patching the modal's own classes would have made the symptom worse, not better, because each attempted override would either also lose to the unlayered rule or paper over the trap for the next dialog consumer.

## Evidence

- 2026-06-03 ([[concepts/native-dialog-showmodal-centering]]) — easter-egg dialog in roadmap UI was off-center because of `<dialog open>` non-modal behavior; `showModal()` fixed it
- 2026-06-13 (Session 19:06, [[concepts/tailwind-v4-layer-cascade-pitfall]]) — OAuth consent modal on Login was off-center because of unlayered `dialog{}` CSS reset; `@layer base` wrap fixed it whole-app; dialog went from horizontal-center to fully centered
- 2026-06-13 (Session 23:06, [[concepts/native-dialog-showmodal-centering]]) — same OAuth consent modal remained *vertically* off-center after the cascade fix; root cause was UA `height: fit-content` preventing `inset-0` from vertically centering; adding `height: auto; inset: auto` to the reset fully fixed it; Playwright confirmed dialog height 158px → 800px, center (600, 79) → (600, 400)
- Three incidents across three sessions, all "dialog won't center," all with entirely different root causes — confirming that diagnostic disambiguation via DevTools computed styles is mandatory before any fix attempt

## Related Concepts

- [[concepts/tailwind-v4-layer-cascade-pitfall]]
- [[concepts/native-dialog-showmodal-centering]]
- [[concepts/css-theme-variable-debugging]]
- [[concepts/component-extraction-closure-pitfalls]] — Adjacent diagnostic discipline: when something "looks correct" but doesn't work, verify *which code path is executing* before tweaking values
