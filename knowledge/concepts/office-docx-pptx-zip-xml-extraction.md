---
title: "Office .docx/.pptx Extraction via Raw ZIP+XML Parsing"
aliases: [docx-zip-fallback, pptx-zip-fallback, office-openxml-zip, no-pandoc-extraction, python-docx-missing-fallback]
tags: [tooling, python, parsing, office, fallback, environment]
sources:
  - "daily/2026-06-19.md"
created: 2026-06-19
updated: 2026-06-19
---

# Office .docx/.pptx Extraction via Raw ZIP+XML Parsing

When `python-docx`, `python-pptx`, and `pandoc` are unavailable on the host, Office Open XML files (`.docx`, `.pptx`, `.xlsx`) can still be read by treating them as plain ZIP archives and parsing the embedded XML directly in Python. `.docx` files contain a `word/document.xml` payload; `.pptx` files contain `ppt/slides/slide*.xml`. Both extract via the standard library `zipfile` module plus an XML parser — no extra packages required. This was the working fallback on `intensesapphire` (the Aeza dev VPS) on 2026-06-19 when none of the conventional Office-reader tools were installed.

## Key Points

- `.docx` and `.pptx` are ZIP archives of an XML document tree — open with `zipfile.ZipFile(path)` and read named entries
- Text content for `.docx` lives in `word/document.xml`; for `.pptx` it is split across `ppt/slides/slide1.xml`, `slide2.xml`, etc.
- XML uses Office's `w:` and `a:` namespaces — extract text from `<w:t>` (Word) and `<a:t>` (PowerPoint drawing text) elements
- Standard library only: `zipfile` + `xml.etree.ElementTree` — no `python-docx`, `python-pptx`, `pandoc`, or `unoconv` required
- Loses structural fidelity (tables, styles, list nesting, embedded images) — use only when text extraction is the goal, not document round-trip

## Details

The Office Open XML format adopted by Word, PowerPoint, and Excel in the late 2000s replaced the legacy binary `.doc`/`.ppt` formats with a ZIP container of XML parts. This was a one-time format pivot whose practical consequence is that any modern Office file can be opened with the Python standard library: `zipfile.ZipFile(path).namelist()` shows the internal structure, and `zipfile.ZipFile(path).read("word/document.xml")` returns the raw payload as bytes. The XML inside uses Microsoft's `w:`/`a:`/`r:` namespaces but is otherwise straightforward to walk with `ElementTree`. A few lines of code recover the visible text from a Word doc; a loop over `ppt/slides/slide*.xml` recovers per-slide text from a PowerPoint deck.

The reason to keep this pattern in the toolbox is that the canonical tooling is frequently missing on minimal dev boxes and CI runners. `python-docx` and `python-pptx` are not on the standard `pip` install list for most projects, and `pandoc` requires either a system package or a Haskell toolchain. On the Trajectory `intensesapphire` dev box on 2026-06-19, none of the three were installed, and the immediate task (extracting text from three `rop/` source documents to ground a project document) couldn't wait for `apt install` cycles. The ZIP+XML approach succeeded on the `паспорт` `.docx` file without any environment changes. The cost is structural fidelity — tables become flat text in document order, list nesting is lost, embedded images are inaccessible without separately reading the `word/media/` parts — but for "read the words and incorporate them into a new artifact," that's acceptable.

The general principle this extends: format specifications are often more accessible than the libraries that wrap them. When a file format is documented (Office Open XML is an ISO standard), the standard library can usually parse it well enough to satisfy a one-off extraction task, even when the polished library is unavailable. The same logic applies to `.xlsx` (parse `xl/sharedStrings.xml` and `xl/worksheets/sheet*.xml`), `.epub` (it's a ZIP of XHTML), and many other "rich" formats that are actually thin wrappers around well-known representations.

## Related Concepts

- [[concepts/shop-parser-architecture]] — Another case of writing a custom parser instead of pulling in a heavyweight dependency; both prefer surgical text extraction over full-fidelity round-trip
- [[concepts/rop-program-director-document]] — The РОП document project that triggered this fallback on 2026-06-19; the interrupted session never finished extracting all three source files
- [[concepts/ide-unsaved-draft-disk-mismatch]] — Discovered in the same session; both are "verify the actual state before acting" lessons that came out of the same interrupted task

## Sources

- [[daily/2026-06-19.md]] — Session (17:53): On `intensesapphire`, `python-docx`/`python-pptx`/`pandoc` were not installed; the working fallback was to open `.docx` and `.pptx` files as `zipfile.ZipFile(...)` archives and parse `word/document.xml` (Word) and `ppt/slides/*.xml` (PowerPoint) directly with `xml.etree.ElementTree`; the паспорт `.docx` was successfully parsed this way before the session was interrupted
