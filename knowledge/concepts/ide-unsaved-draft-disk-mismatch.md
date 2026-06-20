---
title: "IDE Unsaved Draft vs Disk Mismatch — Verify Before Acting"
aliases: [ide-draft-not-on-disk, unsaved-buffer-mismatch, verify-disk-state, ide-selection-not-file, glob-before-assume]
tags: [tooling, ide, debugging, patterns, ground-truth, claude-code]
sources:
  - "daily/2026-06-19.md"
created: 2026-06-19
updated: 2026-06-19
---

# IDE Unsaved Draft vs Disk Mismatch — Verify Before Acting

The IDE-selected content shown in Claude's conversation context can be an **unsaved draft in the editor buffer**, not a file that exists on disk. Acting on the assumption that "I see the file, therefore it's at this path" leads to confused tooling — `Glob` returns nothing, `Read` errors out, follow-up edits target the wrong location or create a sibling file alongside the draft the user actually intended to edit. The diagnostic discipline is to **verify the file exists on disk before assuming anything about its location or contents**, using `ls` / `Glob` / `find` as the first step whenever the IDE shows file-shaped content that hasn't been explicitly saved during the session.

## Key Points

- IDE editor buffers can show drafted content that exists only in memory — the file has not been written to disk yet, but the IDE-selection context block in the conversation transcript looks identical to a saved file's contents
- First-step diagnostic when about to act on IDE-shown content: `ls path/to/file` or `Glob` with the expected pattern — if the file doesn't exist, the user is editing a draft and the next move is to ask, not to assume
- This is distinct from the case where the file exists but is stale relative to disk (modified externally) — that case `Read` catches; the unsaved-draft case `Read` doesn't catch because there's nothing at the path to be stale relative to
- Cyrillic filenames + spaces + special characters compound the diagnostic difficulty because bash globs choke on them — falling back to Python `glob.glob()` or `pathlib.Path.glob()` is more reliable than shell expansion when filenames in the target directory aren't pure ASCII
- General principle: the IDE conversation context shows what the user is *looking at*, which is not necessarily what is *on disk* — treat the context as a hint about user intent, not as authoritative file state

## Details

The trap arises because Claude's conversation context can include "IDE selection" or "active editor content" blocks that look exactly like file contents — they have a path-like header and a body that reads as the file's text. The natural inference is that the file exists at that path with that content. In reality, IDE editor buffers are unsaved-by-default for new files until the user explicitly saves, and many IDE workflows keep buffers dirty for minutes or hours while the user iterates. The conversation context shows the buffer, not the filesystem. On 2026-06-19, this trap fired during the [[concepts/rop-program-director-document]] authoring: the IDE showed a substantial draft of `rop/РОП_источники_данных_X-Trajectory.md` with sections, tables, and structure that read as a real file — but `ls rop/` and `Glob 'rop/**/*.md'` both returned nothing because the user was iterating on the draft in the editor and had not yet hit save. Until the disk-state check ran, the assistant was preparing to "update" a file that didn't exist.

The diagnostic discipline is straightforward and cheap: before any operation that depends on a file existing — Read, Edit, follow-up Bash that references the path — run a one-line existence check. `ls path/to/file 2>&1` returns either a path or "No such file or directory" within ~50ms. `Glob` is the dedicated tool and returns an empty result list when nothing matches. Either is fast enough to run unconditionally as the first step in any task whose premise is "modify this file." The cost of the check is negligible; the cost of acting on a false assumption is a confusing chain of failures that the user has to untangle.

The Cyrillic / special-character variant of the same problem deserves a separate note. Filenames in the `rop/` directory included Cyrillic characters, spaces, and parenthesized phrases — `Руководитель образовательной программы (РОП) в российских вузах….docx` is a real filename from that session. Bash glob expansion under default `IFS` and word-splitting rules mangles these names; the safer pattern is to use Python's `pathlib.Path('rop').glob('*')` or the `Glob` tool directly, both of which treat filenames as opaque strings and don't word-split. This is a tooling-choice corollary of the same "verify before assuming" principle: assume the filenames are well-behaved only after you've successfully iterated them.

The third corollary, surfaced in the same session, is about parallel `Bash` calls: each call runs in its own shell with no shared `cd` state. Issuing `cd rop/` in one `Bash` and then `ls` in a parallel `Bash` produces an `ls` of the wrong directory. The mitigation is to always use absolute paths in commands rather than relying on `cd`, especially when running multiple `Bash` calls in a single message. This is unrelated to the unsaved-draft problem mechanically but is the same broader lesson: don't assume shared state where the harness gives you none.

## Related Concepts

- [[concepts/rop-program-director-document]] — The specific authoring session where this trap fired; the IDE showed a draft that hadn't been saved, and disk-state verification was the missing first step
- [[concepts/office-docx-pptx-zip-xml-extraction]] — Discovered in the same session; both are "verify the actual state of the environment before acting" lessons (here: file existence; there: which tools are installed)
- [[concepts/deployment-env-propagation]] — Same family of "the assumed state of the environment isn't the real state" — here the IDE buffer vs. disk, there the host `.env` vs. the container env

## Sources

- [[daily/2026-06-19.md]] — Session (17:53): During work on the РОП 3.0 document, the IDE context showed substantial drafted content for `rop/РОП_источники_данных_X-Trajectory.md` that turned out to be an unsaved editor buffer, not a file on disk; learned that the assistant should `ls`/`Glob` before assuming a file referenced in IDE context exists; also noted Cyrillic+space filenames in `rop/` need Python `glob`, not bash, and that parallel `Bash` calls don't share `cd` state
