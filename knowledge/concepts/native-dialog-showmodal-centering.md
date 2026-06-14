---
title: "Native <dialog> + showModal() for Top-Layer Centering"
aliases: [dialog-showmodal, dialog-open-non-modal, dialog-top-layer, modal-centering-fix, native-dialog-a11y, dialog-ua-height-fit-content]
tags: [frontend, html, accessibility, dialog, patterns, react-doctor]
sources:
  - "daily/2026-06-03.md"
  - "daily/2026-06-13.md"
created: 2026-06-03
updated: 2026-06-13
---

# Native `<dialog>` + `showModal()` for Top-Layer Centering

The native HTML `<dialog>` element has two distinct modes that look almost identical in markup but behave very differently. `<dialog open>` is **non-modal** — the browser positions it using normal flow + user-agent margins, it does not enter the top layer, it does not get the `::backdrop` pseudo-element, and it does not auto-center. `<dialog>` opened programmatically via `dialogRef.current.showModal()` is **modal** — it enters the browser's top layer (above every stacking context including `position: fixed` with high `z-index`), it gets a backdrop, it traps focus, and the user agent centers it. A dialog that looks off-center despite `display: flex; align-items: center; justify-content: center` on the body is almost always the `open` attribute variant, not a CSS bug. The fix is to mount the element without `open` and call `showModal()` from a `useEffect`.

## Key Points

- `<dialog open>` = non-modal: normal flow positioning, no top layer, no backdrop, no auto-center, no focus trap
- `<dialog>` + `dialogRef.current.showModal()` = modal: top layer (above all `z-index`), `::backdrop` available, centered by UA, focus trapped, Esc closes
- The `open` attribute is **not** the React-idiomatic way to control a dialog — use a ref + imperative method calls in `useEffect`
- react-doctor's a11y rules flag the common workaround of `<div role="dialog">` because it lacks the native focus trap and Esc handling — the native element with `showModal()` is the correct fix
- Cleanup: pair `showModal()` with `close()` in the effect's cleanup function, otherwise unmounting a modal dialog leaves an orphan in the top layer
- **UA `height: fit-content` trap**: even with correct `showModal()` and `class="fixed inset-0 flex items-center justify-center"`, the dialog can still pin to the top of the viewport — the UA stylesheet sets `height: fit-content` on `<dialog>`, which prevents `inset-0` from expanding the height to fill the viewport. The CSS reset must additionally include `height: auto` and `inset: auto` (e.g. in `@layer base`) for the browser's centering to take over. Without the reset, horizontal centering works (`position: fixed` applies) but vertical centering does not because the dialog height never reaches the full viewport.

## Details

The native `<dialog>` element shipped widely in 2022–2023 and is now a viable primitive for modal UI, but its two-mode design is a frequent source of bugs because the markup is so similar. Adding `open` as an attribute in JSX (`<dialog open={isOpen}>`) is the "natural" React way to express "this dialog is visible," but it puts the element in the non-modal branch where the browser treats it as a regular block-level element. There is no top-layer promotion, no backdrop, no auto-centering — the dialog appears wherever normal CSS layout places it, typically near the top of the document with some user-agent margin. From the developer's point of view, the dialog "isn't centered" and the instinct is to add `display: flex` or `position: fixed; inset: 0` to fix it. Those workarounds compete with the dialog's intrinsic positioning and usually produce a partially-fixed result that still looks subtly wrong.

The correct primitive is to mount the dialog *without* `open`, hold a ref to it, and call `showModal()` or `close()` imperatively based on the React state:

```tsx
const ref = useRef<HTMLDialogElement>(null);
useEffect(() => {
  const el = ref.current;
  if (!el) return;
  if (isOpen) el.showModal(); else el.close();
  return () => { if (el.open) el.close(); };
}, [isOpen]);
return <dialog ref={ref}>...</dialog>;
```

`showModal()` does several things at once that no amount of CSS can replicate: it adds the dialog to the browser's *top layer* (a rendering layer that sits above every stacking context, so `z-index` is irrelevant to it); it makes `::backdrop` available as a pseudo-element that covers everything below; it traps Tab focus inside the dialog; and it makes Esc fire a `cancel` event that closes the dialog by default. The auto-centering is a side effect of top-layer placement plus the user agent's default `margin: auto` on dialogs in that layer. None of these behaviors are available with the `open` attribute alone.

The other reason to prefer the native element is that react-doctor's accessibility checks flag the common pre-`<dialog>` workaround of `<div role="dialog" aria-modal="true">`. That pattern has no built-in focus trap, no Esc handling, and no top layer — the developer must implement all three in JavaScript, and the lint rule reflects that hand-rolled modals are typically incomplete on at least one of those axes. Replacing the `<div role="dialog">` with a real `<dialog>` + `showModal()` resolves the a11y finding *and* delivers the correct behavior in one change.

## Related Concepts

- [[concepts/trajectory-roadmap-feature]] — The easter-egg dialog in the roadmap UI was originally built with `<dialog open>` and rendered off-center; switching to `showModal()` fixed both the centering and a react-doctor a11y warning
- [[concepts/react-doctor-lint-patterns]] — The a11y rule that flags `<div role="dialog">` workarounds, pointing toward the native `<dialog>` + `showModal()` solution
- [[concepts/css-theme-variable-debugging]] — Different bug class, same diagnostic pattern: a UI that "looks wrong" despite correct-seeming CSS is often a wrong-primitive bug, not a wrong-value bug — verify the primitive before tweaking values
- [[connections/dialog-centering-bug-families]] — The connection article that catalogs all known dialog centering root causes and explains why the instinct to tweak centering CSS always fails — diagnose via DevTools computed styles first

## Sources

- [[daily/2026-06-03.md]] — Session (09:06): Easter-egg dialog in the "Моя траектория" UI was rendered off-center because it used `<dialog open>` (non-modal, UA margin-positioned, not in top layer); switching to `<dialog>` + `dialogRef.current.showModal()` put it in the top layer with auto-centering and also resolved a react-doctor a11y warning about a `<div role="dialog">` workaround
- [[daily/2026-06-13.md]] — Session (23:06): OAuth consent modal on Login remained vertically off-center after the unlayered `dialog{}` CSS cascade fix (from `@layer base` fix) was already in place; root cause was UA `height: fit-content` on `<dialog>` preventing `inset-0` from expanding height; adding `height: auto` and `inset: auto` to the reset centered the dialog vertically; Playwright screenshot confirmed dialog height changed from 158px to 800px and center moved from (600, 79) to (600, 400)
