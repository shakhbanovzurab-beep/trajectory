/**
 * Pyodide loader + rich runner that captures stdout, matplotlib figures
 * (rendered as inline PNGs) and the repr of the last expression (so a trailing
 * `df` line renders a DataFrame as an HTML table — Jupyter-like behaviour).
 *
 * A shared-globals `kernel` lets the notebook step hand us one runtime where
 * variables persist between cells.
 */

const PYODIDE_URL = 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full'
const SCRIPT_URL = `${PYODIDE_URL}/pyodide.js`

type PyodideAPI = {
  runPythonAsync: (code: string, opts?: { globals?: unknown }) => Promise<unknown>
  loadPackage: (names: string | string[]) => Promise<void>
  globals: {
    set: (name: string, value: unknown) => void
    get: (name: string) => unknown
  }
  FS: { writeFile: (path: string, data: string) => void }
  toPy?: (obj: unknown) => unknown
  pyimport?: (name: string) => unknown
}

let pyodidePromise: Promise<PyodideAPI> | null = null
let matplotlibPatched = false

function _ensureScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve()
  const existing = document.querySelector<HTMLScriptElement>(`script[src="${SCRIPT_URL}"]`)
  if (existing) {
    if ((window as Window & { loadPyodide?: unknown }).loadPyodide) return Promise.resolve()
    return new Promise((resolve, reject) => {
      existing.addEventListener('load', () => resolve())
      existing.addEventListener('error', () => reject(new Error('Pyodide script load failed')))
    })
  }
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = SCRIPT_URL
    script.async = true
    script.addEventListener('load', () => resolve())
    script.addEventListener('error', () => reject(new Error('Pyodide script load failed')))
    document.head.appendChild(script)
  })
}

export async function loadPyodideOnce(): Promise<PyodideAPI> {
  if (pyodidePromise) return pyodidePromise
  pyodidePromise = (async () => {
    await _ensureScript()
    const loader = (window as Window & {
      loadPyodide?: (opts: { indexURL: string }) => Promise<PyodideAPI>
    }).loadPyodide
    if (!loader) throw new Error('loadPyodide not available')
    return loader({ indexURL: PYODIDE_URL })
  })()
  return pyodidePromise
}

const _PATCH_MATPLOTLIB = `
import io, base64
import matplotlib
matplotlib.use("AGG")
import matplotlib.pyplot as plt

_figure_buffer = []

def _capture_show(*args, **kwargs):
    for num in plt.get_fignums():
        fig = plt.figure(num)
        buf = io.BytesIO()
        fig.savefig(buf, format="png", bbox_inches="tight", dpi=110)
        _figure_buffer.append(base64.b64encode(buf.getvalue()).decode("ascii"))
        plt.close(fig)

plt.show = _capture_show
`

async function _ensureMatplotlibPatched(pyodide: PyodideAPI): Promise<void> {
  if (matplotlibPatched) return
  try {
    await pyodide.loadPackage(['matplotlib'])
    await pyodide.runPythonAsync(_PATCH_MATPLOTLIB)
    matplotlibPatched = true
  } catch {
    /* matplotlib is optional — if not used, nothing to patch */
  }
}

export interface RichRunResult {
  stdout: string
  error: string | null
  images: string[]
  html: string | null
  reprText: string | null
}

const _RUN_HARNESS = `
import sys, io, ast, base64, traceback

_display_html_buffer = []
_display_text_buffer = []

def display(*objs, **kwargs):
    """Jupyter-compatible display(): routes each obj to the best renderer."""
    for obj in objs:
        html = None
        for attr in ("_repr_html_", "to_html"):
            try:
                if hasattr(obj, attr):
                    candidate = getattr(obj, attr)()
                    if isinstance(candidate, str) and candidate.strip():
                        html = candidate
                        break
            except Exception:
                pass
        if html is None:
            try:
                import pandas as _pd
                if isinstance(obj, _pd.DataFrame):
                    html = obj.to_html(classes="lms-df")
                elif isinstance(obj, _pd.Series):
                    html = obj.to_frame().to_html(classes="lms-df")
            except Exception:
                pass
        if html:
            _display_html_buffer.append(html)
        else:
            try:
                _display_text_buffer.append(repr(obj))
            except Exception:
                _display_text_buffer.append(str(obj))

# Make display() visible at module scope for user code.
import builtins as _builtins
_builtins.display = display


def _trajectory_render(value):
    """Render the implicit last-expression value."""
    if value is None:
        return None, None
    for attr in ("_repr_html_",):
        try:
            if hasattr(value, attr):
                html = getattr(value, attr)()
                if isinstance(html, str) and html.strip():
                    return html, None
        except Exception:
            pass
    try:
        import pandas as _pd
        if isinstance(value, _pd.DataFrame):
            return value.to_html(classes="lms-df"), None
        if isinstance(value, _pd.Series):
            return value.to_frame().to_html(classes="lms-df"), None
    except Exception:
        pass
    try:
        return None, repr(value)
    except Exception:
        return None, str(value)


def _trajectory_run(source):
    try:
        import matplotlib.pyplot as _plt
        _figure_buffer.clear()
    except Exception:
        pass
    _display_html_buffer.clear()
    _display_text_buffer.clear()
    _buf = io.StringIO()
    old_out, old_err = sys.stdout, sys.stderr
    sys.stdout = sys.stderr = _buf
    _last_html = None
    _last_repr = None
    _err = None
    try:
        tree = ast.parse(source, mode="exec")
        if tree.body and isinstance(tree.body[-1], ast.Expr):
            last = tree.body.pop()
            exec(compile(ast.Module(body=tree.body, type_ignores=[]),
                         "<cell>", "exec"), globals())
            value = eval(compile(ast.Expression(last.value),
                                 "<cell>", "eval"), globals())
            _last_html, _last_repr = _trajectory_render(value)
        else:
            exec(compile(tree, "<cell>", "exec"), globals())
    except Exception:
        _err = traceback.format_exc()
    finally:
        sys.stdout, sys.stderr = old_out, old_err
    try:
        images = list(_figure_buffer)
        _figure_buffer.clear()
    except Exception:
        images = []
    html_chunks = list(_display_html_buffer)
    _display_html_buffer.clear()
    text_chunks = list(_display_text_buffer)
    _display_text_buffer.clear()
    # Compose final html: concatenate displayed html objects, then last-expr
    # html (if any). Text displays are appended to stdout stream.
    stdout_text = _buf.getvalue()
    if text_chunks:
        stdout_text = stdout_text + "\\n".join(text_chunks) + "\\n"
    final_html = None
    html_parts = [h for h in html_chunks if h]
    if _last_html:
        html_parts.append(_last_html)
    if html_parts:
        final_html = "<div class='lms-display-stack'>" + "".join(html_parts) + "</div>"
    return {
        "stdout": stdout_text,
        "error": _err,
        "images": images,
        "html": final_html,
        "repr": _last_repr,
    }
`

let harnessInstalled = false

async function _ensureHarness(pyodide: PyodideAPI): Promise<void> {
  if (harnessInstalled) return
  await pyodide.runPythonAsync(_RUN_HARNESS)
  harnessInstalled = true
}

function _unwrapProxy(raw: unknown): Record<string, unknown> {
  if (raw && typeof raw === 'object' && 'toJs' in raw) {
    const proxy = raw as {
      toJs: (opts: { dict_converter: typeof Object.fromEntries }) => unknown
    }
    return proxy.toJs({ dict_converter: Object.fromEntries }) as Record<string, unknown>
  }
  return (raw as Record<string, unknown>) ?? {}
}

export async function runRich(
  pyodide: PyodideAPI, code: string, packages: string[] = [],
): Promise<RichRunResult> {
  try {
    if (packages.length) await pyodide.loadPackage(packages)
    await _ensureMatplotlibPatched(pyodide)
    await _ensureHarness(pyodide)
    pyodide.globals.set('_trajectory_source', code)
    const raw = await pyodide.runPythonAsync('_trajectory_run(_trajectory_source)')
    const obj = _unwrapProxy(raw)
    const images = Array.isArray(obj.images)
      ? (obj.images as unknown[]).filter((x): x is string => typeof x === 'string')
      : []
    return {
      stdout: typeof obj.stdout === 'string' ? obj.stdout : '',
      error: typeof obj.error === 'string' ? obj.error : null,
      images,
      html: typeof obj.html === 'string' ? obj.html : null,
      reprText: typeof obj.repr === 'string' ? obj.repr : null,
    }
  } catch (err) {
    return {
      stdout: '', error: err instanceof Error ? err.message : String(err),
      images: [], html: null, reprText: null,
    }
  }
}

interface TestRunResult {
  passed: boolean
  tests: Array<{ name: string; passed: boolean; message: string }>
  stdout: string
  error: string | null
}

const _TESTS_HARNESS = `
import sys, importlib.util
_results = []
def _run_tests(source_code, tests_code):
    spec = importlib.util.spec_from_loader('solution', loader=None)
    mod = importlib.util.module_from_spec(spec)
    exec(source_code, mod.__dict__)
    sys.modules['solution'] = mod
    ns = {}
    exec(tests_code, ns)
    for name, fn in list(ns.items()):
        if not (name.startswith('test_') and callable(fn)):
            continue
        try:
            fn()
            _results.append({'name': name, 'passed': True, 'message': ''})
        except Exception as e:
            _results.append({
                'name': name,
                'passed': False,
                'message': f"{type(e).__name__}: {e}",
            })
    return _results
`

export async function runTests(
  pyodide: PyodideAPI, userCode: string, testsCode: string, packages: string[],
): Promise<TestRunResult> {
  try {
    if (packages.length) {
      await pyodide.loadPackage(packages)
    }
    await pyodide.runPythonAsync(_TESTS_HARNESS)
    pyodide.globals.set('_user_code', userCode)
    pyodide.globals.set('_tests_code', testsCode)
    const raw = (await pyodide.runPythonAsync(
      '_run_tests(_user_code, _tests_code)',
    )) as { toJs?: (opts: { dict_converter: typeof Object.fromEntries }) => unknown }
    const tests = (raw && typeof raw === 'object' && 'toJs' in raw
      ? (raw.toJs?.({ dict_converter: Object.fromEntries }) as Array<{
          name: string; passed: boolean; message: string
        }>)
      : (raw as unknown as Array<{ name: string; passed: boolean; message: string }>)) ?? []
    const passed = tests.length > 0 && tests.every((t) => t.passed)
    return { passed, tests, stdout: '', error: null }
  } catch (err) {
    return {
      passed: false, tests: [], stdout: '',
      error: err instanceof Error ? err.message : String(err),
    }
  }
}

async function resetKernel(pyodide: PyodideAPI): Promise<void> {
  try {
    await pyodide.runPythonAsync(
      'globals().clear()\n' +
      'import builtins; globals().update(vars(builtins))\n',
    )
  } catch { /* best effort */ }
  harnessInstalled = false
  matplotlibPatched = false
}
