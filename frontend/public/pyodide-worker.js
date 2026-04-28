/* Pyodide runner that executes in a Web Worker so the main UI thread never
 * blocks. Also supports streaming stdout/stderr via postMessage, matplotlib
 * figure capture, pandas/display HTML rendering, and co-operative interrupt
 * via SharedArrayBuffer when cross-origin isolation is available. */

// eslint-disable-next-line no-restricted-globals
self.importScripts('https://cdn.jsdelivr.net/pyodide/v0.26.4/full/pyodide.js')

let pyodide = null
let loading = null
let interruptBuffer = null
const pkgsLoaded = new Set()

const HARNESS = `
import sys, io, ast, base64, traceback

_figure_buffer = []
_display_html_buffer = []
_display_text_buffer = []
_stream_proxy = None

class _Stream:
    def __init__(self, name):
        self.name = name
    def write(self, text):
        if _stream_proxy is not None:
            try:
                _stream_proxy(self.name, text)
            except Exception:
                pass
        return len(text)
    def flush(self):
        pass
    def isatty(self):
        return False

def _install_streams(proxy):
    global _stream_proxy
    _stream_proxy = proxy
    sys.stdout = _Stream("stdout")
    sys.stderr = _Stream("stderr")

def _install_matplotlib_hook():
    try:
        import matplotlib
        matplotlib.use("AGG")
        import matplotlib.pyplot as plt
        def _capture_show(*a, **kw):
            for num in plt.get_fignums():
                fig = plt.figure(num)
                buf = io.BytesIO()
                fig.savefig(buf, format="png", bbox_inches="tight", dpi=110)
                _figure_buffer.append(base64.b64encode(buf.getvalue()).decode("ascii"))
                plt.close(fig)
        plt.show = _capture_show
    except Exception:
        pass

def display(*objs, **kwargs):
    for obj in objs:
        html = None
        try:
            if hasattr(obj, "_repr_html_"):
                candidate = obj._repr_html_()
                if isinstance(candidate, str) and candidate.strip():
                    html = candidate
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

import builtins as _builtins
_builtins.display = display

def _render_value(value):
    if value is None:
        return None, None
    try:
        if hasattr(value, "_repr_html_"):
            html = value._repr_html_()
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
    _figure_buffer.clear()
    _display_html_buffer.clear()
    _display_text_buffer.clear()
    err = None
    last_html = None
    last_repr = None
    try:
        tree = ast.parse(source, mode="exec")
        if tree.body and isinstance(tree.body[-1], ast.Expr):
            last = tree.body.pop()
            exec(compile(ast.Module(body=tree.body, type_ignores=[]),
                         "<cell>", "exec"), globals())
            value = eval(compile(ast.Expression(last.value),
                                 "<cell>", "eval"), globals())
            last_html, last_repr = _render_value(value)
        else:
            exec(compile(tree, "<cell>", "exec"), globals())
    except KeyboardInterrupt:
        err = "KeyboardInterrupt — прервано пользователем"
    except Exception:
        err = traceback.format_exc()
    html_parts = list(_display_html_buffer)
    _display_html_buffer.clear()
    if last_html:
        html_parts.append(last_html)
    final_html = ("<div class='lms-display-stack'>" + "".join(html_parts) + "</div>"
                  if html_parts else None)
    text_chunks = list(_display_text_buffer)
    _display_text_buffer.clear()
    extra_text = ("\\n".join(text_chunks) + "\\n") if text_chunks else ""
    images = list(_figure_buffer)
    _figure_buffer.clear()
    return {
        "error": err,
        "images": images,
        "html": final_html,
        "repr": last_repr,
        "extra_text": extra_text,
    }

def _reset_namespace():
    mine = {k: v for k, v in globals().items() if k.startswith("_") or k in (
        "sys", "io", "ast", "base64", "traceback", "_Stream", "display",
        "_trajectory_run", "_reset_namespace", "_install_streams",
        "_install_matplotlib_hook",
    )}
    globals().clear()
    globals().update(mine)
    _install_matplotlib_hook()
`

async function ensurePyodide() {
  if (pyodide) return pyodide
  if (loading) return loading
  // eslint-disable-next-line no-undef
  loading = loadPyodide({ indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.26.4/full/' })
    .then(async (py) => {
      pyodide = py
      await py.runPythonAsync(HARNESS)
      py.runPython('_install_matplotlib_hook()')
      if (interruptBuffer) {
        py.setInterruptBuffer(interruptBuffer)
      }
      return py
    })
  return loading
}

async function ensurePackages(packages) {
  if (!packages || packages.length === 0) return
  const py = await ensurePyodide()
  const fresh = packages.filter((p) => !pkgsLoaded.has(p))
  if (fresh.length === 0) return
  await py.loadPackage(fresh)
  fresh.forEach((p) => pkgsLoaded.add(p))
}

self.onmessage = async (e) => {
  const msg = e.data || {}
  try {
    if (msg.cmd === 'init-interrupt') {
      interruptBuffer = msg.buffer ? new Uint8Array(msg.buffer) : null
      if (pyodide && interruptBuffer) {
        pyodide.setInterruptBuffer(interruptBuffer)
      }
      self.postMessage({ type: 'ready' })
      return
    }
    if (msg.cmd === 'load') {
      await ensurePackages(msg.packages)
      self.postMessage({ type: 'loaded', id: msg.id })
      return
    }
    if (msg.cmd === 'run') {
      const { id, code, packages } = msg
      await ensurePackages(packages)
      const py = await ensurePyodide()
      const streamProxy = (stream, text) => {
        self.postMessage({ type: 'stream', id, stream, text })
      }
      py.globals.set('_trajectory_stream_proxy', streamProxy)
      py.runPython('_install_streams(_trajectory_stream_proxy)')
      py.globals.set('_trajectory_source', code)
      let resultObj = null
      try {
        resultObj = await py.runPythonAsync('_trajectory_run(_trajectory_source)')
      } catch (err) {
        self.postMessage({
          type: 'result', id,
          payload: {
            error: err && err.message ? err.message : String(err),
            images: [], html: null, repr: null, extra_text: '',
          },
        })
        return
      }
      const unwrapped = (resultObj && typeof resultObj === 'object' && 'toJs' in resultObj)
        ? resultObj.toJs({ dict_converter: Object.fromEntries })
        : resultObj
      self.postMessage({ type: 'result', id, payload: unwrapped })
      return
    }
    if (msg.cmd === 'reset') {
      const py = await ensurePyodide()
      py.runPython('_reset_namespace()')
      self.postMessage({ type: 'reset-done', id: msg.id })
      return
    }
  } catch (err) {
    self.postMessage({
      type: 'error', id: msg.id,
      error: err && err.message ? err.message : String(err),
    })
  }
}

self.postMessage({ type: 'booted' })
