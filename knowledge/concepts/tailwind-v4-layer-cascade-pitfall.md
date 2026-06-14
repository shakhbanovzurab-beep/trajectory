---
title: "Tailwind v4 Layer Cascade Pitfall — Unlayered CSS Beats @layer utilities"
aliases: [tailwind-v4-cascade, unlayered-css-pitfall, dialog-reset-cascade, tailwind-layer-base, css-layer-utilities-override]
tags: [frontend, css, tailwind, debugging, cascade, dialog, patterns]
sources:
  - "daily/2026-06-13.md"
created: 2026-06-13
updated: 2026-06-13
---

# Tailwind v4 Layer Cascade Pitfall — Unlayered CSS Beats @layer utilities

In Tailwind v4 every utility class is emitted inside `@layer utilities`. CSS layers have a strict ordering rule: **any rule written outside a layer outranks every rule written inside one**, regardless of selector specificity. A plain `dialog { position: static }` reset at the top of `index.css` therefore silently beats `.fixed` (which Tailwind emits as `@layer utilities { .fixed { position: fixed } }`) on every `<dialog>` in the app. The fix is to put the reset inside `@layer base` so the normal cascade resumes and utilities win as expected.

## Key Points

- Tailwind v4 emits utilities inside `@layer utilities` — they lose to *any* unlayered rule of compatible specificity
- A bare `dialog { position: static }` at top level of `index.css` silently neutralizes every `.fixed`, `.absolute`, `.sticky` on `<dialog>` elements
- Fix: wrap the reset in `@layer base { dialog { position: static } }` — base sits below utilities in Tailwind's layer order, so utilities win
- Specificity intuition does **not** apply across layers: a layered single-class selector beats an unlayered tag selector only when the layer order says so; in practice "unlayered beats layered" is the rule to remember
- **Second trap — `height: fit-content` UA default**: even after the position fix, native `<dialog>` elements are not vertically centered because the browser UA stylesheet sets `height: fit-content`. Tailwind's `inset-0` sets `top: 0; right: 0; bottom: 0; left: 0` but does **not** touch `height`. The dialog hugs the top of the viewport despite `top: 0` and `bottom: 0` both being set.
- **Complete `@layer base` reset** must include `height: auto` and `inset: auto` in addition to `position: static; margin: 0; padding: 0; border: 0`. With `height: auto` and `inset: auto` present, `.fixed.inset-0` on the dialog then wins both `position` and `height`, placing the dialog correctly at viewport center. Playwright-verified: dialog height 158 px → 800 px, center (600, 79) → (600, 400) after adding `height: auto; inset: auto`.
- Canary elements for this regression: emoji-picker dialogs that set only `{ left, top }` inline (no `position`) — they reveal whether the global `dialog` reset is layered correctly

## Details

CSS Cascade Layers (`@layer`) introduce a new dimension to the cascade that sits *above* specificity. The browser first picks a winner by layer order — unlayered rules are conventionally treated as the highest layer — and only then falls back to specificity within the same layer. Tailwind v4 uses this aggressively: `@layer theme, base, components, utilities` is declared at the top of the generated stylesheet, so anything the user writes outside those layers automatically outranks every Tailwind utility. This is a deliberate design choice that makes user resets predictable when used correctly, but it turns into a footgun when a reset is written naively at the top of `index.css` without thinking about layers.

The Trajectory bug on 2026-06-13 is a clean illustration. A `dialog { position: static; margin: 0; padding: 0; border: 0 }` reset was added to `frontend/src/index.css` to normalize the native `<dialog>` element's user-agent styles. The reset sat at file top level, unlayered. The Login screen rendered an OAuth consent `<dialog>` with `className="fixed inset-0 ..."` — a textbook Tailwind centering pattern that should have positioned the modal at viewport `(0,0)` with `inset-0` filling the screen. Instead, every `<dialog>` in the app received `position: static` because the unlayered reset beat the `@layer utilities` `.fixed` rule. The modal became a normal in-flow block. On the Login page specifically, the wrapper was `flex items-center justify-center` with the form as one child — when the static dialog joined as a flex sibling, the pair was centered as a *group*, which visually placed the modal in the right half of the screen. That asymmetric symptom is what hid the root cause: every other modal in the app was technically also broken, but most lived inside containers where `position: static` looked indistinguishable from "modal not open."

The fix is a one-line wrapping: `@layer base { dialog { position: static; ... } }`. `base` is below `utilities` in Tailwind's declared layer order, so when `.fixed` lands on a `<dialog>`, the layered utility wins cleanly. The diagnostic that nails this down once you suspect it: open DevTools on a misbehaving dialog, look at Computed → `position`, and check the "rule" column. If the winning rule is an unlayered `dialog { position: static }` and a `.fixed` rule shows up crossed-out below it despite higher specificity-intuition, you have the layer bug. The general rule to internalize: in a Tailwind v4 project, **never write unlayered rules in `index.css`** — always pick a layer (`base`, `components`, or your own custom layer below `utilities`).

The other practical takeaway: emoji-picker dialogs are a useful canary because they set only `left` and `top` inline and rely on `position: fixed` coming from somewhere else (a utility class or the UA default). If the global `dialog` reset is layered correctly, the picker opens at the cursor; if not, it collapses to the document's normal flow. Watching the picker after any `index.css` change is a cheap regression check.

## Related Concepts

- [[concepts/native-dialog-showmodal-centering]] — The other half of the dialog centering story: even with the correct CSS, you still need `<dialog>` + `showModal()` rather than `<dialog open>` to get top-layer centering; both must be right for native dialogs to render as expected
- [[concepts/css-theme-variable-debugging]] — Same diagnostic shape (UI looks wrong, CSS seems right, the bug is in *which* rule wins); both require stepping back from values to the cascade/context rather than tweaking the value
- [[concepts/monaco-editor-self-hosting]] — Another Tailwind/CSP-era frontend pitfall where the symptom appears on one feature but the root cause is global stylesheet/loader configuration; same "fix the global, not the symptom" principle

## Sources

- [[daily/2026-06-13.md]] — Session (19:06): OAuth consent modal on Login rendered off-center; root cause was an unlayered `dialog { position: static }` reset in `frontend/src/index.css` beating `.fixed` (emitted inside `@layer utilities` by Tailwind v4); fix was to wrap the reset in `@layer base`; visible asymmetry only on Login because its `flex items-center justify-center` wrapper made the static dialog a centered flex sibling of the form; emoji-picker dialogs identified as the canary for any regression in the global `dialog` reset; commit `df26c4f`
- [[daily/2026-06-13.md]] — Session (23:06): second dialog centering regression — even with position fixed by the `@layer base` wrap, dialogs were pinned to the top of the viewport; root cause was the browser UA `height: fit-content` on `<dialog>` which `inset-0` does not override; fixed by adding `height: auto; inset: auto` to the `@layer base` dialog reset; headless Playwright confirmed: dialog height 158 px → 800 px, center (600, 79) → (600, 400)
