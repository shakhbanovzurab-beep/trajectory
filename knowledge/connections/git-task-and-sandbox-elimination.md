---
title: "Connection: Git-Task GitHub Migration and Sandbox Elimination"
connects:
  - "concepts/lms-git-task-github-migration"
  - "concepts/sandbox-hardening"
sources:
  - "daily/2026-04-24.md"
created: 2026-04-24
updated: 2026-04-24
---

# Connection: Git-Task GitHub Migration and Sandbox Elimination

## The Connection

The self-hosted git-task system ran `git` commands on the server via `subprocess`, which required sandboxing considerations similar to those applied during the security audit for the Python sandbox. The migration to GitHub-hosted repos entirely eliminates server-side code execution for git tasks — verification happens via REST API calls, not by cloning repos and inspecting files on disk.

## Key Insight

Moving execution to a third-party platform (GitHub) is a different class of security solution than sandboxing. The Python sandbox needed `resource.setrlimit` and AST-level blocking because student Python code must run on Trajectory's server. Git tasks had the same fundamental problem — student-pushed code existed on the server and git operations ran as subprocess calls. The GitHub migration eliminates this category of risk entirely: the server never clones, checks out, or executes any student code. All interaction happens through GitHub's authenticated REST API, where GitHub handles the security boundary. This is analogous to how the browser-based Pyodide runner eliminates server-side Python sandbox concerns — in both cases, moving execution off the server is a stronger security posture than sandboxing on the server.

## Evidence

The 2026-04-16 security audit hardened the Python sandbox with `resource.setrlimit` and AST-level blocking. On 2026-04-24, `lms_git_service.py` was rewritten to remove all `subprocess` calls, `shutil.rmtree`, and `tempfile` usage — the entire server-side git toolchain was eliminated. The service now uses only `httpx` HTTP calls to GitHub's API. No student code touches the server filesystem.

## Related Concepts

- [[concepts/lms-git-task-github-migration]]
- [[concepts/sandbox-hardening]]
- [[concepts/browser-python-runner]]
