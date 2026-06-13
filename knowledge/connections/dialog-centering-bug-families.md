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

"My `<dialog>` is rendering off-center" is a single user-visible symptom with at least three distinct root causes on Trajectory's frontend, none of which is "the centering CSS is wrong." Each cause requires a different fix and looking at the wrong layer wastes hours. The three known families:

1. **Non-modal `<dialog open>` instead of `showModal()`** — the dialog is non-modal, sits in normal flow with user-agent margins, never enters the browser's top layer. Fix: `dialogRef.current.showModal()` from a `useEffect` ([[concepts/native-dialog-showmodal-centering]]).
2. **Unlayered CSS rule outranking Tailwind utilities** — a `dialog { position: static }` reset outside any `@layer` block beats `class="fixed"` in Tailwind v4's cascade. The dialog collapses to `position: static` and gets pulled into the parent's flex flow. Fix: move the reset into `@layer base` ([[concepts/tailwind-v4-layer-cascade-pitfall]]).
3. **`<div role="dialog">` workaround** — no top layer, no focus trap, manually-positioned with CSS that usually drifts as the page layout evolves. Fix: replace with a real `<dialog>` + `showModal()`.

## Key Insight

The pattern that ties these together is the same as the [[concepts/css-theme-variable-debugging]] lesson: **a UI that "looks wrong" despite correct-seeming source code is almost always a wrong-primitive or wrong-context bug, not a wrong-value bug.** The instinct to tweak the centering CSS (`add display: flex`, `try margin: auto`, `try position: fixed; inset: 0`) treats the symptom — wherever the actual problem lives, the surface-level CSS will fight it and either lose (the rules don't apply) or produce a partially-fixed result that still looks subtly off. The diagnostic move in all three cases is the same: **open DevTools, look at the computed styles, find the rule that is actually winning, and trace it back to its source.** Only then is it visible whether the dialog is non-modal, whether an unlayered reset is overriding the utility, or whether the workaround `<div>` was missing a fundamental dialog primitive.

The Login.tsx OAuth-modal bug from 2026-06-13 is the clearest example of why surface-level fixes fail. The dialog *did* have `class="fixed inset-0 flex items-center justify-center"`. Inspecting source CSS would have shown nothing wrong. Only computed-style inspection revealed `position: static` overriding `position: fixed`, which then pointed at the unlayered `dialog{}` rule three files away in `index.css`. Patching the modal's own classes would have made the symptom worse, not better, because each attempted override would either also lose to the unlayered rule or paper over the trap for the next dialog consumer.

## Evidence

- 2026-06-03 ([[concepts/native-dialog-showmodal-centering]]) — easter-egg dialog in roadmap UI was off-center because of `<dialog open>` non-modal behavior; `showModal()` fixed it
- 2026-06-13 ([[concepts/tailwind-v4-layer-cascade-pitfall]]) — OAuth consent modal on Login was off-center because of unlayered `dialog{}` CSS reset; `@layer base` wrap fixed it whole-app
- The two incidents are 10 days apart, both presented as "dialog won't center," and the fixes were entirely different — confirming the rule that "dialog centering bug" needs diagnostic disambiguation before any fix attempt

## Related Concepts

- [[concepts/tailwind-v4-layer-cascade-pitfall]]
- [[concepts/native-dialog-showmodal-centering]]
- [[concepts/css-theme-variable-debugging]]
- [[concepts/component-extraction-closure-pitfalls]] — Adjacent diagnostic discipline: when something "looks correct" but doesn't work, verify *which code path is executing* before tweaking values
