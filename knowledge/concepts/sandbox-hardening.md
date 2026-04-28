---
title: "Sandbox Hardening"
aliases: [sandbox-security, resource-limits, ast-blocking]
tags: [security, backend, sandbox, python]
sources:
  - "daily/2026-04-16.md"
created: 2026-04-16
updated: 2026-04-16
---

# Sandbox Hardening

The Trajectory sandbox service (`sandbox_service.py`) was hardened on 2026-04-16 with OS-level resource limits via `resource.setrlimit` and AST-level blocking of dangerous Python builtins. This defense-in-depth approach restricts both what the sandboxed code can consume (memory, processes, file writes) and what it can execute (no `eval`, `exec`, `compile`, `getattr`, `open`, or dunder attribute access).

## Key Points

- `resource.setrlimit` enforces: 256MB RAM limit, 0 subprocesses, 1MB max file write size
- Isolated Python mode with empty `PATH` and `HOME=/tmp` — sandboxed code cannot discover or execute system binaries
- AST-level analysis blocks calls to `eval`, `exec`, `compile`, `getattr`, `open` before code execution begins
- `__dunder__` attribute access is also blocked at the AST level — prevents sandbox escapes via `__import__`, `__builtins__`, `__class__.__mro__` chains
- AST-level blocking is more robust than string-based restrictions because it operates on the parsed syntax tree, not raw text — string manipulation tricks cannot bypass it

## Details

The Trajectory platform includes a sandbox feature that allows execution of user-provided Python code in a restricted environment. Prior to the 2026-04-16 hardening, the sandbox relied primarily on string-based restrictions — checking the source code text for forbidden patterns. This approach is fragile: an attacker can bypass string checks via string concatenation (`"ev" + "al"`), Unicode normalization, variable aliasing, or other obfuscation techniques.

The hardened sandbox operates at two layers. The first layer is OS-level resource isolation using Python's `resource` module. `resource.setrlimit(resource.RLIMIT_AS, ...)` caps the virtual memory at 256MB, preventing memory exhaustion attacks. `resource.setrlimit(resource.RLIMIT_NPROC, (0, 0))` prevents the sandboxed process from spawning subprocesses (no `subprocess.Popen`, no `os.fork`). `resource.setrlimit(resource.RLIMIT_FSIZE, ...)` limits file writes to 1MB, preventing disk exhaustion. Additionally, the process environment is stripped: `PATH` is set to an empty string (preventing command discovery) and `HOME` is set to `/tmp` (isolating from the host user's home directory).

The second layer is AST-level analysis. Before executing the user's code, the sandbox parses it using Python's `ast` module and walks the syntax tree to identify forbidden constructs. Calls to `eval()`, `exec()`, `compile()`, `getattr()`, and `open()` are detected regardless of how they are referenced — because AST analysis operates on the parsed function call nodes, not on the raw text. Attribute access nodes are also checked: any access to names starting and ending with double underscores (`__dunder__`) is blocked. This prevents the classic Python sandbox escape chain of `().__class__.__bases__[0].__subclasses__()` to find dangerous builtins via the MRO.

The combination of AST analysis (preventing dangerous operations) and resource limits (constraining resource consumption) provides defense in depth: even if an attacker found a way past the AST checks, the resource limits would constrain the damage. Conversely, even if resource limits were somehow bypassed, the AST checks would prevent execution of dangerous builtins.

## Related Concepts

- [[concepts/trajectory-security-audit]] - Sandbox hardening was part of the comprehensive security audit
- [[concepts/sql-like-injection-prevention]] - Another input validation pattern from the same security audit, operating at the SQL layer rather than the Python execution layer

## Sources

- [[daily/2026-04-16.md]] - Session (21:13): Sandbox hardened with resource.setrlimit (256MB RAM, 0 subprocesses, 1MB fwrite), isolated Python mode, AST-level blocking of eval/exec/compile/getattr/open and __dunder__ attributes
