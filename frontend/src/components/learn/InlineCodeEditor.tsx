import { lazy, Suspense, useEffect, useRef, useState } from 'react'
import { useAppStore } from '@/src/lib/store'

const Editor = lazy(() => import('@monaco-editor/react'))

type MonacoAPI = {
  editor: {
    defineTheme: (name: string, theme: Record<string, unknown>) => void
    setTheme: (name: string) => void
  }
  KeyMod: { Shift: number; CtrlCmd: number }
  KeyCode: { Enter: number }
}
type MonacoEditor = {
  addCommand: (keybinding: number, handler: () => void) => void
}
type BeforeMount = (monaco: MonacoAPI) => void
type OnMount = (editor: MonacoEditor, monaco: MonacoAPI) => void

type MonacoRegisterCompletion = (
  monaco: unknown, editor: unknown,
) => () => void

const _LIGHT_THEME = 'datrix-inline-light'
const _DARK_THEME = 'datrix-inline-dark'

// Kick off Monaco asset download the first time anything imports us. We use a
// dynamic import so @monaco-editor/react still stays out of the initial bundle
// (bundler splits it into its own chunk). We also point Monaco at jsdelivr
// (CSP-allowlisted) to match the chunk's own sourcemap host — otherwise the
// browser chases a nonexistent `loader.js.map` and logs a 404.
let _preloaded: Promise<unknown> | null = null
export function preloadMonaco(): Promise<unknown> {
  if (_preloaded) return _preloaded
  _preloaded = import('@monaco-editor/react').then(({ loader }) => {
    // Served from our own nginx (see frontend/Dockerfile). No third-party CDN
    // -> no cross-origin sourcemap 404s, no CSP relaxations, no network hop.
    loader.config({ paths: { vs: '/monaco/vs' } })
    return loader.init()
  })
  return _preloaded
}

const _DARK_TOKENS = [
  { token: '', foreground: 'E8EAED' },
  { token: 'keyword', foreground: 'C586C0', fontStyle: 'bold' },
  { token: 'keyword.python', foreground: 'C586C0', fontStyle: 'bold' },
  { token: 'string', foreground: 'CE9178' },
  { token: 'string.python', foreground: 'CE9178' },
  { token: 'number', foreground: 'B5CEA8' },
  { token: 'comment', foreground: '6A9955', fontStyle: 'italic' },
  { token: 'comment.python', foreground: '6A9955', fontStyle: 'italic' },
  { token: 'type', foreground: '4EC9B0' },
  { token: 'type.identifier', foreground: '4EC9B0' },
  { token: 'identifier', foreground: '9CDCFE' },
  { token: 'identifier.python', foreground: '9CDCFE' },
  { token: 'function', foreground: 'DCDCAA' },
  { token: 'predefined', foreground: '4EC9B0' },
  { token: 'operator', foreground: 'D4D4D4' },
  { token: 'delimiter', foreground: 'D4D4D4' },
  { token: 'keyword.sql', foreground: '569CD6', fontStyle: 'bold' },
]

const _LIGHT_TOKENS = [
  { token: '', foreground: '24292E' },
  { token: 'keyword', foreground: 'D73A49', fontStyle: 'bold' },
  { token: 'keyword.python', foreground: 'D73A49', fontStyle: 'bold' },
  { token: 'string', foreground: '032F62' },
  { token: 'number', foreground: '005CC5' },
  { token: 'comment', foreground: '6A737D', fontStyle: 'italic' },
  { token: 'type', foreground: '6F42C1' },
  { token: 'identifier', foreground: '24292E' },
  { token: 'function', foreground: '6F42C1' },
  { token: 'predefined', foreground: '005CC5' },
  { token: 'keyword.sql', foreground: 'AF00DB', fontStyle: 'bold' },
]

const _beforeMount: BeforeMount = (monaco) => {
  monaco.editor.defineTheme(_DARK_THEME, {
    base: 'vs-dark',
    inherit: true,
    rules: _DARK_TOKENS,
    colors: {
      'editor.background': '#00000000',
      'editor.foreground': '#E8EAED',
      'editor.lineHighlightBackground': '#ffffff10',
      'editorGutter.background': '#00000000',
      'editorLineNumber.foreground': '#5f6368',
      'editorLineNumber.activeForeground': '#9aa0a6',
      'editor.selectionBackground': '#2563eb66',
      'editorCursor.foreground': '#E8EAED',
    },
  })
  monaco.editor.defineTheme(_LIGHT_THEME, {
    base: 'vs',
    inherit: true,
    rules: _LIGHT_TOKENS,
    colors: {
      'editor.background': '#00000000',
      'editor.foreground': '#24292E',
      'editor.lineHighlightBackground': '#00000008',
      'editorGutter.background': '#00000000',
      'editorLineNumber.foreground': '#94a3b8',
      'editorLineNumber.activeForeground': '#64748b',
      'editor.selectionBackground': '#93c5fdaa',
      'editorCursor.foreground': '#24292E',
    },
  })
}

interface Props {
  value: string
  onChange?: (value: string) => void
  language?: string
  /** Fixed height. Pass `"auto"` to grow with content (default: 360px). */
  height?: string | number | 'auto'
  readOnly?: boolean
  minimal?: boolean
  showLineNumbers?: boolean
  registerCompletion?: MonacoRegisterCompletion
  /** Fires when user presses Shift+Enter in the editor (Jupyter: run+advance). */
  onShiftEnter?: () => void
  /** Fires on Ctrl+Enter / Cmd+Enter (Jupyter: run in place). */
  onCtrlEnter?: () => void
  /** Fires when user focuses the editor — used to mark cell as selected. */
  onFocus?: () => void
}

const _LINE_HEIGHT_PX = 20
const _AUTO_MIN_PX = 96
const _AUTO_MAX_PX = 520
const _VERT_PADDING_PX = 28

function _autoHeight(value: string, fontSize: number): number {
  const lines = value ? value.split('\n').length : 1
  const lineH = Math.round(fontSize * 1.45)
  const approx = lines * lineH + _VERT_PADDING_PX
  return Math.max(_AUTO_MIN_PX, Math.min(_AUTO_MAX_PX, approx))
}

export default function InlineCodeEditor({
  value, onChange, language = 'python', height = '360px',
  readOnly = false, minimal = false, showLineNumbers = true,
  registerCompletion, onShiftEnter, onCtrlEnter, onFocus,
}: Props) {
  const shiftEnterRef = useRef(onShiftEnter)
  const ctrlEnterRef = useRef(onCtrlEnter)
  const focusRef = useRef(onFocus)
  shiftEnterRef.current = onShiftEnter
  ctrlEnterRef.current = onCtrlEnter
  focusRef.current = onFocus
  const theme = useAppStore((s) => s.theme)
  const [ready, setReady] = useState(false)
  const [autoHeight, setAutoHeight] = useState<number>(() =>
    height === 'auto' ? _autoHeight(value, minimal ? 13 : 14) : 0)
  const disposeRef = useRef<(() => void) | null>(null)

  useEffect(() => {
    if (height !== 'auto') return
    setAutoHeight(_autoHeight(value, minimal ? 13 : 14))
  }, [value, height, minimal])

  useEffect(() => {
    const t = theme === 'dark' ? _DARK_THEME : _LIGHT_THEME
    const api = (window as unknown as {
      monaco?: { editor: { setTheme: (name: string) => void } }
    }).monaco
    if (api) api.editor.setTheme(t)
  }, [theme, ready])

  useEffect(() => () => {
    disposeRef.current?.()
    disposeRef.current = null
  }, [])

  const monacoTheme = theme === 'dark' ? _DARK_THEME : _LIGHT_THEME

  const onMount: OnMount = (editor, monaco) => {
    ;(window as unknown as { monaco?: unknown }).monaco = monaco
    if (registerCompletion) {
      disposeRef.current?.()
      disposeRef.current = registerCompletion(monaco, editor)
    }
    // Register Jupyter-style run shortcuts via Monaco's keybinding service.
    // DOM-level listeners fire too late: Monaco inserts `\n` on Enter before
    // keydown bubbles. Registering here intercepts inside the editor itself.
    editor.addCommand(
      monaco.KeyMod.Shift | monaco.KeyCode.Enter,
      () => { shiftEnterRef.current?.() },
    )
    editor.addCommand(
      monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter,
      () => { ctrlEnterRef.current?.() },
    )
    const withFocus = editor as MonacoEditor & {
      onDidFocusEditorWidget?: (cb: () => void) => { dispose: () => void }
    }
    if (withFocus.onDidFocusEditorWidget && focusRef.current) {
      withFocus.onDidFocusEditorWidget(() => focusRef.current?.())
    }
    setReady(true)
  }

  const effectiveHeight = height === 'auto' ? `${autoHeight}px` : height

  // Empty placeholder while Monaco assets fetch — user sees the code content
  // area where the editor will appear, no "Loading…" text.
  const placeholder = (
    <pre
      style={{ height: effectiveHeight }}
      className="m-0 w-full px-3 py-3 text-[13px] font-mono text-foreground whitespace-pre overflow-hidden"
    >
      {value}
    </pre>
  )

  return (
    <Suspense fallback={placeholder}>
      <Editor
        height={effectiveHeight}
        defaultLanguage={language}
        value={value}
        loading={placeholder}
        onChange={(v) => onChange?.(v ?? '')}
        theme={monacoTheme}
        beforeMount={_beforeMount}
        onMount={onMount}
        options={{
          minimap: { enabled: false },
          fontSize: minimal ? 13 : 14,
          readOnly,
          lineNumbers: showLineNumbers ? 'on' : 'off',
          scrollBeyondLastLine: false,
          renderLineHighlight: 'line',
          padding: { top: 12, bottom: 12 },
          lineDecorationsWidth: showLineNumbers ? 8 : 2,
          lineNumbersMinChars: showLineNumbers ? 3 : 0,
          overviewRulerLanes: 0,
          hideCursorInOverviewRuler: true,
          overviewRulerBorder: false,
          scrollbar: {
            verticalScrollbarSize: 8,
            horizontalScrollbarSize: 8,
          },
        }}
      />
    </Suspense>
  )
}
