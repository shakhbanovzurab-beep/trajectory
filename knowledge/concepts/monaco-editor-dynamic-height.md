---
title: "Monaco Editor Height Calculation"
aliases: [monaco-height-auto, monaco-zero-height, editor-height-fix]
tags: [frontend, monaco, editor, css, debugging]
sources:
  - "daily/2026-04-23.md"
created: 2026-04-23
updated: 2026-04-23
---

# Monaco Editor Height Calculation

Monaco Editor requires an explicit pixel height — setting `height="auto"` causes the editor to collapse to 0px, rendering code invisible. The fix calculates height from content: `lines * lineHeight + padding`, clamped between 96px (minimum) and 520px (maximum). This was discovered on 2026-04-23 when the notebook visual port showed empty editor cells.

## Key Points

- Monaco Editor's container collapses to 0px when given `height="auto"` — the editor does not intrinsically size to its content
- Fix: calculate height as `numberOfLines * lineHeight + padding`, clamped to `[96px, 520px]`
- The minimum 96px ensures even empty cells are visible and clickable; the maximum 520px prevents a single long cell from dominating the viewport
- This is a fundamental Monaco constraint — it uses an absolutely positioned overlay canvas, so it cannot participate in normal CSS flow layout
- The bug was not visible during development with short test snippets; it surfaced when porting a real Jupyter notebook with varying cell lengths

## Details

Monaco Editor renders its content using an absolutely positioned canvas layer overlaid on a container div. Unlike standard HTML elements that grow to fit their content, Monaco requires its container to have a definite pixel height — the editor fills whatever space is provided but cannot compute its own height from content. When the container has `height: auto`, it collapses to zero because there is no content in the normal flow to give it height (the content is on the absolutely positioned canvas).

The content-based height calculation works by querying the editor model for its line count (`model.getLineCount()`), multiplying by the configured line height (typically 18-20px), and adding padding for the top/bottom gutters. The result is clamped between 96px and 520px to ensure usability at both extremes: very short cells (1-2 lines) get at least 96px to provide a comfortable editing target, and very long cells (50+ lines) are capped at 520px with a scrollbar to prevent a single cell from pushing other content off-screen.

This pattern also requires recalculation when the editor content changes (e.g., when a student types new lines). The editor's `onDidChangeModelContent` event triggers a height recalculation, which updates the container's style. This creates a responsive editing experience where the cell grows as the student adds lines, up to the maximum.

Explicit Monaco token rules were also added for both dark and light themes during the same session. Dark theme uses VS Code colors (C586C0 for keywords, CE9178 for strings, B5CEA8 for numbers), light theme uses GitHub palette (D73A49 for keywords, 032F62 for strings, 005CC5 for constants).

## Related Concepts

- [[concepts/monaco-editor-self-hosting]] - Monaco self-hosting migration that preceded this height fix
- [[concepts/lms-notebook-platform-features]] - The notebook component where this height calculation is applied
- [[concepts/lms-step-component-architecture]] - The step architecture containing notebook and Python steps with Monaco editors

## Sources

- [[daily/2026-04-23.md]] - Session (11:25): Monaco height="auto" collapsed to 0px after notebook visual port; fixed with lines * lineHeight + padding clamped to [96px, 520px]; explicit token rules for dark/light themes
