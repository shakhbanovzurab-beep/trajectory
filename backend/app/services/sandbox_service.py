"""Sandboxed Python code execution for live coding challenges.

Runs user-submitted code in a subprocess with timeout and output capture.
Compares results against predefined test cases from the Blind 75 problem bank.
"""

from __future__ import annotations

import ast
import json
import logging
import subprocess
import sys
import tempfile
from functools import lru_cache
from pathlib import Path
from typing import Any, Dict, List, Optional

logger = logging.getLogger(__name__)

TIMEOUT_SECONDS = 10
MAX_OUTPUT_CHARS = 4000

_PROBLEMS_FILE = Path(__file__).parent.parent.parent / "problems" / "blind75.json"

_FORBIDDEN_IMPORTS = frozenset({
    "os", "sys", "subprocess", "socket", "requests",
    "urllib", "http", "ftplib", "smtplib", "shutil",
    "pathlib", "importlib", "ctypes", "multiprocessing",
    "signal", "resource", "code", "pty", "struct",
    "mmap", "gc", "builtins", "io", "pickle",
    "shelve", "marshal", "tempfile", "glob",
    "threading", "asyncio", "concurrent",
})

# ── Runner boilerplate ──────────────────────────────────────────────────────

_RUNNER_HEADER = """\
import json as _json
import sys as _sys
import time as _time
import traceback as _traceback
from collections import deque as _deque
from typing import List, Optional, Dict, Tuple, Set

class ListNode:
    def __init__(self, val=0, next=None):
        self.val = val
        self.next = next

class TreeNode:
    def __init__(self, val=0, left=None, right=None):
        self.val = val
        self.left = left
        self.right = right

def _ll(lst):
    if not lst:
        return None
    h = ListNode(lst[0])
    c = h
    for v in lst[1:]:
        c.next = ListNode(v)
        c = c.next
    return h

def _ll_out(n):
    r = []
    while n:
        r.append(n.val)
        n = n.next
    return r

def _tree(lst):
    if not lst:
        return None
    root = TreeNode(lst[0])
    q = _deque([root])
    i = 1
    while q and i < len(lst):
        n = q.popleft()
        if i < len(lst) and lst[i] is not None:
            n.left = TreeNode(lst[i])
            q.append(n.left)
        i += 1
        if i < len(lst) and lst[i] is not None:
            n.right = TreeNode(lst[i])
            q.append(n.right)
        i += 1
    return root

def _tree_out(root):
    if not root:
        return []
    r = []
    q = _deque([root])
    while q:
        n = q.popleft()
        if n:
            r.append(n.val)
            q.append(n.left)
            q.append(n.right)
        else:
            r.append(None)
    while r and r[-1] is None:
        r.pop()
    return r

_ARG_CONV = {"linked_list": _ll, "tree": _tree,
             "linked_list_list": lambda x: [_ll(lst) for lst in x]}
_OUT_CONV = {"linked_list": _ll_out, "tree": _tree_out}
"""

_RUNNER_FOOTER = """\

def _cmp(result, expected, mode):
    if mode == "sorted":
        try: return sorted(result) == sorted(expected)
        except TypeError: return result == expected
    if mode == "sorted_nested":
        def _s(x): return tuple(sorted(x)) if isinstance(x, list) else x
        try: return sorted(_s(x) for x in result) == sorted(_s(x) for x in expected)
        except TypeError: return result == expected
    if mode == "sorted_groups":
        def _sg(g): return tuple(sorted(g))
        try: return sorted(_sg(g) for g in result) == sorted(_sg(g) for g in expected)
        except TypeError: return result == expected
    if mode == "palindrome_max":
        s = result
        return s == s[::-1] and len(s) == len(expected)
    return result == expected

_sol_cls = globals().get("Solution")
if _sol_cls is not None:
    _fn = getattr(_sol_cls(), _fn_name_, None)
else:
    _fn = globals().get(_fn_name_)
if _fn is None:
    print(_json.dumps({"error": f"Method '{_fn_name_}' not found in Solution"}))
    _sys.exit(0)

_results = []
for _i, _tc in enumerate(_test_cases_):
    _t0 = _time.perf_counter()
    try:
        _raw_args = _tc["args"]
        _atypes = _tc.get("arg_types") or []
        _args = []
        for _k, _a in enumerate(_raw_args):
            _conv = _atypes[_k] if _k < len(_atypes) else None
            _args.append(_ARG_CONV[_conv](_a) if _conv and _conv in _ARG_CONV else _a)
        _mode = _tc.get("runner_mode", "standard")
        if _mode == "in_place_linked":
            if _sol_cls is not None:
                _fn = getattr(_sol_cls(), _fn_name_)
            _fn(*_args)
            _raw = _args[0]
        else:
            if _sol_cls is not None:
                _fn = getattr(_sol_cls(), _fn_name_)
            _raw = _fn(*_args)
        _otype = _tc.get("output_type")
        _result = _OUT_CONV[_otype](_raw) if _otype and _otype in _OUT_CONV else _raw
        _ms = round((_time.perf_counter() - _t0) * 1000, 2)
        _cmode = _tc.get("compare", "exact")
        _passed = _cmp(_result, _tc["expected"], _cmode)
        _results.append({"index": _i, "passed": _passed, "result": _result,
                         "expected": _tc["expected"], "elapsed_ms": _ms})
    except Exception as _e:
        _ms = round((_time.perf_counter() - _t0) * 1000, 2)
        _results.append({"index": _i, "passed": False,
                         "error": str(_e), "elapsed_ms": _ms})

print(_json.dumps(_results))
"""

# ── Problem loading ─────────────────────────────────────────────────────────


@lru_cache(maxsize=1)
def _load_problems() -> Dict[str, Any]:
    data = json.loads(_PROBLEMS_FILE.read_text(encoding="utf-8"))
    return {p["id"]: p for p in data["problems"]}


def get_problem(problem_id: str) -> Optional[Dict[str, Any]]:
    """Return a single problem dict (without test_cases for client display)."""
    p = _load_problems().get(problem_id)
    if not p:
        return None
    return {k: v for k, v in p.items() if k != "test_cases"}


def list_problems() -> List[Dict[str, Any]]:
    """Return summary list for the AI prompt."""
    return [
        {"id": p["id"], "title": p["title"], "difficulty": p["difficulty"],
         "category": p["category"], "tags": p["tags"], "sandbox": p.get("sandbox", False)}
        for p in _load_problems().values()
    ]


# ── Code validation ─────────────────────────────────────────────────────────


_FORBIDDEN_BUILTINS = frozenset({
    "__import__", "eval", "exec", "compile",
    "open", "getattr", "setattr", "delattr",
    "globals", "locals", "vars", "dir",
    "breakpoint", "exit", "quit", "type",
    "hasattr", "memoryview", "classmethod",
})

# Runtime bypass patterns that AST analysis can miss
_FORBIDDEN_PATTERNS = frozenset({
    "__builtins__", "__subclasses__", "__bases__",
    "__class__", "__mro__", "__loader__", "__spec__",
    "__code__", "__globals__", "__closure__",
    "__import__", "__dict__", "__getattr__",
})


def _check_forbidden_calls(tree: ast.AST) -> Optional[str]:
    for node in ast.walk(tree):
        if isinstance(node, ast.Call):
            func = node.func
            name = func.id if isinstance(func, ast.Name) else None
            if name in _FORBIDDEN_BUILTINS:
                return f"Use of '{name}' is not allowed in sandbox"
            # Block attribute access to __builtins__, __import__, etc.
            if isinstance(func, ast.Attribute) and func.attr in _FORBIDDEN_BUILTINS:
                return f"Use of '.{func.attr}' is not allowed in sandbox"
        # Block direct attribute access to dunder names
        if isinstance(node, ast.Attribute) and node.attr.startswith("__"):
            return f"Access to '{node.attr}' is not allowed in sandbox"
    return None


def _check_forbidden_imports(tree: ast.AST) -> Optional[str]:
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            for alias in node.names:
                mod = alias.name.split(".")[0]
                if mod in _FORBIDDEN_IMPORTS:
                    return f"Import of '{mod}' is not allowed"
        elif isinstance(node, ast.ImportFrom):
            mod = (node.module or "").split(".")[0]
            if mod in _FORBIDDEN_IMPORTS:
                return f"Import of '{mod}' is not allowed"
    return None


def validate_code(code: str) -> Optional[str]:
    """Return error string if code is invalid, else None."""
    # String-level check for runtime bypass patterns (metaclass tricks, etc.)
    for pat in _FORBIDDEN_PATTERNS:
        if pat in code:
            return f"Use of '{pat}' is not allowed in sandbox"
    # Block chr/ord-based string reconstruction of forbidden names
    import re
    if re.search(r"chr\s*\(", code):
        return "Use of 'chr()' is not allowed in sandbox"
    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        return f"SyntaxError: {exc}"
    err = _check_forbidden_imports(tree)
    if err:
        return err
    return _check_forbidden_calls(tree)


# ── Script building ─────────────────────────────────────────────────────────


def _enrich_test_cases(test_cases: List[Dict], problem: Dict) -> List[Dict]:
    """Inject arg_types / output_type / runner_mode into each test case."""
    arg_types = problem.get("arg_types") or []
    output_type = problem.get("output_type")
    runner_mode = problem.get("runner_mode", "standard")
    enriched = []
    for tc in test_cases:
        enriched.append({
            **tc,
            "arg_types": arg_types,
            "output_type": output_type,
            "runner_mode": runner_mode,
        })
    return enriched


def _build_runner(user_code: str, fn_name: str, test_cases: List[Dict]) -> str:
    preamble = (
        f"_fn_name_ = {repr(fn_name)}\n"
        f"_test_cases_ = {repr(test_cases)}\n"
    )
    return _RUNNER_HEADER + "\n" + user_code + "\n\n" + preamble + _RUNNER_FOOTER


# ── Execution ───────────────────────────────────────────────────────────────


def _execute_script(script: str) -> tuple[str, str, int]:
    with tempfile.NamedTemporaryFile(mode="w", suffix=".py",
                                     delete=False, encoding="utf-8") as f:
        f.write(script)
        path = f.name
    try:
        # Run with resource limits: no network, limited memory/CPU
        wrapper = (
            "import resource, sys;"
            "resource.setrlimit(resource.RLIMIT_AS, (256*1024*1024, 256*1024*1024));"
            "resource.setrlimit(resource.RLIMIT_NPROC, (0, 0));"
            "resource.setrlimit(resource.RLIMIT_FSIZE, (1024*1024, 1024*1024));"
            f"exec(open({path!r}).read())"
        )
        result = subprocess.run(
            [sys.executable, "-S", "-I", "-c", wrapper],
            capture_output=True,
            text=True,
            timeout=TIMEOUT_SECONDS,
            env={
                "PATH": "",
                "HOME": "/tmp",
                "PYTHONDONTWRITEBYTECODE": "1",
                "PYTHONHASHSEED": "0",
            },
            cwd="/tmp",
        )
        return result.stdout[:MAX_OUTPUT_CHARS], result.stderr[:MAX_OUTPUT_CHARS], result.returncode
    except subprocess.TimeoutExpired:
        return "", "Time limit exceeded", -1
    finally:
        Path(path).unlink(missing_ok=True)


def _parse_output(stdout: str, stderr: str) -> Dict[str, Any]:
    if not stdout.strip():
        return {"status": "error", "error": stderr or "No output", "test_results": []}
    try:
        data = json.loads(stdout.strip())
    except json.JSONDecodeError:
        return {"status": "error", "error": f"Bad output: {stdout[:200]}", "test_results": []}
    if isinstance(data, dict) and "error" in data:
        return {"status": "error", "error": data["error"], "test_results": []}
    results = data if isinstance(data, list) else []
    passed = sum(1 for r in results if r.get("passed"))
    status = "passed" if passed == len(results) and results else "failed"
    return {"status": status, "passed": passed, "total": len(results), "test_results": results}


# ── Public interface ─────────────────────────────────────────────────────────


def run_code(problem_id: str, code: str) -> Dict[str, Any]:
    """Validate and execute user code against problem test cases."""
    problem = _load_problems().get(problem_id)
    if not problem:
        return {"status": "error", "error": "Problem not found", "test_results": []}
    if not problem.get("sandbox", False):
        return {"status": "error", "error": "This problem does not support auto-testing", "test_results": []}
    err = validate_code(code)
    if err:
        return {"status": "error", "error": err, "test_results": []}
    test_cases = _enrich_test_cases(problem.get("test_cases", []), problem)
    script = _build_runner(code, problem["function_name"], test_cases)
    stdout, stderr, _ = _execute_script(script)
    return _parse_output(stdout, stderr)
