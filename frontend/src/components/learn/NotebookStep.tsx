import { useCallback, useEffect, useMemo, useReducer, useRef } from 'react'
import type { LearnStep } from '@/src/lib/learnApi'
import { learnApi } from '@/src/lib/learnApi'
import Cell, {
  type CellModel, type CellType, type GradeStatus,
} from '@/src/components/learn/notebook/Cell'
import NotebookToolbar from '@/src/components/learn/notebook/Toolbar'
import { useNotebookKernel } from '@/src/components/learn/notebook/useKernel'
import { useExplainDialog } from '@/src/components/learn/ExplainDialog'
import { Button } from '@/src/components/ui/button'
import { toast } from 'sonner'
import '@/src/components/learn/notebook/notebook.css'

interface RawCell {
  type: CellType
  source: string
  expected_output?: string
}

interface Snapshot { ts: number; label: string; cells: CellModel[] }

type DragHint = { id: string; position: 'before' | 'after' } | null

interface State {
  cells: CellModel[]
  selectedId: string | null
  collapsed: boolean
  showLineNumbers: boolean
  snapshots: Snapshot[]
  draggingId: string | null
  dragHint: DragHint
}

type Action =
  | { type: 'select'; id: string }
  | { type: 'update-source'; id: string; value: string }
  | { type: 'run-start'; id: string }
  | {
      type: 'run-end'; id: string; output: CellModel['output']
      exec: number; ms: number; grade: GradeStatus
    }
  | { type: 'insert-below'; id: string | null; cell: CellModel }
  | { type: 'delete'; id: string }
  | { type: 'move'; id: string; dir: -1 | 1 }
  | { type: 'set-type'; id: string; cellType: CellType }
  | { type: 'toggle-md-edit'; id: string }
  | { type: 'toggle-output'; id: string }
  | { type: 'collapse-all' }
  | { type: 'toggle-line-numbers' }
  | { type: 'replace-cells'; cells: CellModel[] }
  | { type: 'save-snapshot'; snapshot: Snapshot }
  | { type: 'drop-snapshot'; index: number }
  | { type: 'drag-start'; id: string }
  | { type: 'drag-over'; id: string; position: 'before' | 'after' }
  | { type: 'drag-end' }
  | { type: 'drop-cell' }

function _makeCell(
  type: CellType, source: string, expected: string | null = null,
): CellModel {
  const id = `c-${Math.random().toString(36).slice(2, 10)}`
  return {
    id, type, source,
    executionCount: null, running: false, output: null,
    editingMarkdown: false,
    lastDurationMs: null,
    outputCollapsed: false,
    expectedOutput: expected,
    gradeStatus: null,
  }
}

function _parseCells(content: Record<string, unknown>): CellModel[] {
  const raw = content.cells
  if (!Array.isArray(raw)) return []
  return raw
    .map((c): CellModel | null => {
      if (!c || typeof c !== 'object') return null
      const obj = c as RawCell
      const t = obj.type === 'code' ? 'code' : 'markdown'
      const src = typeof obj.source === 'string' ? obj.source : ''
      const exp = typeof obj.expected_output === 'string'
        ? obj.expected_output : null
      return _makeCell(t, src, exp)
    })
    .filter((c): c is CellModel => c !== null)
}

function _packages(content: Record<string, unknown>): string[] {
  const raw = content.packages
  if (!Array.isArray(raw)) return []
  return raw.filter((x): x is string => typeof x === 'string')
}

function _updateCell(
  cells: CellModel[], id: string, patch: Partial<CellModel>,
): CellModel[] {
  return cells.map((c) => (c.id === id ? { ...c, ...patch } : c))
}

function _reorderForDrop(
  cells: CellModel[], draggingId: string, hint: DragHint,
): CellModel[] {
  if (!hint) return cells
  const src = cells.findIndex((c) => c.id === draggingId)
  const target = cells.findIndex((c) => c.id === hint.id)
  if (src < 0 || target < 0) return cells
  const moving = cells[src]
  const without = cells.filter((c) => c.id !== draggingId)
  let targetIdx = without.findIndex((c) => c.id === hint.id)
  if (hint.position === 'after') targetIdx += 1
  const next = [...without]
  next.splice(targetIdx, 0, moving)
  return next
}

function _reduce(state: State, action: Action): State {
  switch (action.type) {
    case 'select': return { ...state, selectedId: action.id }
    case 'update-source':
      return {
        ...state,
        cells: _updateCell(state.cells, action.id, { source: action.value }),
      }
    case 'run-start':
      return {
        ...state,
        cells: _updateCell(state.cells, action.id, {
          running: true, output: null, gradeStatus: null,
        }),
      }
    case 'run-end':
      return {
        ...state,
        cells: _updateCell(state.cells, action.id, {
          running: false, output: action.output,
          executionCount: action.exec, lastDurationMs: action.ms,
          editingMarkdown: false, gradeStatus: action.grade,
        }),
      }
    case 'insert-below': {
      if (!action.id) {
        return {
          ...state, cells: [...state.cells, action.cell],
          selectedId: action.cell.id,
        }
      }
      const idx = state.cells.findIndex((c) => c.id === action.id)
      const next = [...state.cells]
      next.splice(idx + 1, 0, action.cell)
      return { ...state, cells: next, selectedId: action.cell.id }
    }
    case 'delete': {
      const idx = state.cells.findIndex((c) => c.id === action.id)
      if (idx < 0) return state
      const next = state.cells.filter((c) => c.id !== action.id)
      const newSel = next[idx] ?? next[idx - 1] ?? null
      return { ...state, cells: next, selectedId: newSel?.id ?? null }
    }
    case 'move': {
      const idx = state.cells.findIndex((c) => c.id === action.id)
      const target = idx + action.dir
      if (idx < 0 || target < 0 || target >= state.cells.length) return state
      const next = [...state.cells]
      ;[next[idx], next[target]] = [next[target], next[idx]]
      return { ...state, cells: next }
    }
    case 'set-type':
      return {
        ...state,
        cells: _updateCell(state.cells, action.id, {
          type: action.cellType, editingMarkdown: false,
        }),
      }
    case 'toggle-md-edit':
      return {
        ...state,
        cells: _updateCell(state.cells, action.id, { editingMarkdown: true }),
      }
    case 'toggle-output':
      return {
        ...state,
        cells: state.cells.map((c) => (c.id === action.id
          ? { ...c, outputCollapsed: !c.outputCollapsed } : c)),
      }
    case 'collapse-all':
      return { ...state, collapsed: !state.collapsed }
    case 'toggle-line-numbers':
      return { ...state, showLineNumbers: !state.showLineNumbers }
    case 'replace-cells':
      return {
        ...state, cells: action.cells,
        selectedId: action.cells[0]?.id ?? null,
      }
    case 'save-snapshot':
      return {
        ...state,
        snapshots: [action.snapshot, ...state.snapshots].slice(0, 20),
      }
    case 'drop-snapshot':
      return {
        ...state,
        snapshots: state.snapshots.filter((_, i) => i !== action.index),
      }
    case 'drag-start':
      return { ...state, draggingId: action.id, dragHint: null }
    case 'drag-over':
      return {
        ...state,
        dragHint: { id: action.id, position: action.position },
      }
    case 'drag-end':
      return { ...state, draggingId: null, dragHint: null }
    case 'drop-cell': {
      if (!state.draggingId) return state
      const next = _reorderForDrop(state.cells, state.draggingId, state.dragHint)
      return { ...state, cells: next, draggingId: null, dragHint: null }
    }
  }
}

function _storageKey(stepId: number): string {
  return `lms_nb_${stepId}`
}

function _snapshotsKey(stepId: number): string {
  return `lms_nb_snaps_${stepId}`
}

function _hydrate(stepId: number, fallback: CellModel[]): CellModel[] {
  if (stepId === 0 || typeof localStorage === 'undefined') return fallback
  try {
    const raw = localStorage.getItem(_storageKey(stepId))
    if (!raw) return fallback
    const parsed = JSON.parse(raw) as { cells?: Array<Partial<CellModel>> }
    if (!Array.isArray(parsed.cells) || parsed.cells.length === 0) return fallback
    return parsed.cells.map((c) => _makeCell(
      c.type === 'code' ? 'code' : 'markdown',
      typeof c.source === 'string' ? c.source : '',
      typeof c.expectedOutput === 'string' ? c.expectedOutput : null,
    ))
  } catch { return fallback }
}

function _hydrateSnapshots(stepId: number): Snapshot[] {
  if (stepId === 0 || typeof localStorage === 'undefined') return []
  try {
    const raw = localStorage.getItem(_snapshotsKey(stepId))
    if (!raw) return []
    const parsed = JSON.parse(raw) as Snapshot[]
    return Array.isArray(parsed) ? parsed : []
  } catch { return [] }
}

function _initState(step: LearnStep): State {
  const parsed = _parseCells(step.content)
  const fallback = parsed.length > 0 ? parsed : [_makeCell('code', '')]
  const cells = _hydrate(step.id, fallback)
  return {
    cells,
    selectedId: cells[0]?.id ?? null,
    collapsed: false,
    showLineNumbers: true,
    snapshots: _hydrateSnapshots(step.id),
    draggingId: null,
    dragHint: null,
  }
}

function _serializeCell(c: CellModel): RawCell {
  return {
    type: c.type, source: c.source,
    ...(c.expectedOutput ? { expected_output: c.expectedOutput } : {}),
  }
}

function _toIpynb(cells: CellModel[]): string {
  const jupyterCells = cells.map((c) => ({
    cell_type: c.type === 'code' ? 'code' : 'markdown',
    metadata: {},
    source: c.source.split(/(\n)/).filter((x) => x.length > 0),
    ...(c.type === 'code' ? { execution_count: c.executionCount, outputs: [] } : {}),
  }))
  return JSON.stringify({
    cells: jupyterCells,
    metadata: {
      kernelspec: {
        display_name: 'Python 3 (Pyodide)',
        language: 'python', name: 'python3',
      },
      language_info: { name: 'python' },
    },
    nbformat: 4,
    nbformat_minor: 5,
  }, null, 2)
}

function _download(filename: string, text: string): void {
  const blob = new Blob([text], { type: 'application/x-ipynb+json' })
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}

function _gradeCell(cell: CellModel, out: CellModel['output']): GradeStatus {
  if (!cell.expectedOutput) return null
  if (!out) return 'failed'
  if (out.error) return 'failed'
  return out.stdout.trim() === cell.expectedOutput.trim() ? 'passed' : 'failed'
}

export default function NotebookStep({
  step, onComplete,
}: { step: LearnStep; onComplete: () => void }) {
  const [state, dispatch] = useReducer(_reduce, step, _initState)
  const packages = _packages(step.content)
  const kernel = useNotebookKernel(packages)
  const execRef = useRef(1)
  const stateRef = useRef(state)
  stateRef.current = state
  const explain = useExplainDialog()

  const alreadyDone = step.progress?.state === 'completed'

  // Autosave cells to localStorage (debounced by 400ms).
  useEffect(() => {
    if (step.id === 0 || typeof localStorage === 'undefined') return
    const timer = setTimeout(() => {
      try {
        const payload = { cells: state.cells.map(_serializeCell) }
        localStorage.setItem(_storageKey(step.id), JSON.stringify(payload))
      } catch { /* ignore quota errors */ }
    }, 400)
    return () => clearTimeout(timer)
  }, [state.cells, step.id])

  // Persist snapshots.
  useEffect(() => {
    if (step.id === 0 || typeof localStorage === 'undefined') return
    try {
      localStorage.setItem(_snapshotsKey(step.id), JSON.stringify(state.snapshots))
    } catch { /* ignore */ }
  }, [state.snapshots, step.id])

  const runCell = useCallback(async (id: string) => {
    const cell = stateRef.current.cells.find((c) => c.id === id)
    if (!cell) return
    if (cell.type === 'markdown') {
      dispatch({
        type: 'run-end', id, output: null,
        exec: cell.executionCount ?? 0, ms: 0, grade: null,
      })
      return
    }
    dispatch({ type: 'run-start', id })
    const started = performance.now()
    const outcome = await kernel.run(cell.source)
    const duration = Math.round(performance.now() - started)
    const exec = execRef.current
    execRef.current = exec + 1
    const grade = _gradeCell(cell, outcome)
    dispatch({
      type: 'run-end', id, output: outcome, exec, ms: duration, grade,
    })
  }, [kernel])

  const runAndAdvance = useCallback(async (id: string) => {
    await runCell(id)
    const cells = stateRef.current.cells
    const idx = cells.findIndex((c) => c.id === id)
    const next = cells[idx + 1]
    if (next) {
      dispatch({ type: 'select', id: next.id })
    } else {
      const fresh = _makeCell('code', '')
      dispatch({ type: 'insert-below', id, cell: fresh })
    }
  }, [runCell])

  const insertBelow = useCallback((id: string | null, type: CellType) => {
    dispatch({ type: 'insert-below', id, cell: _makeCell(type, '') })
  }, [])

  const runAll = useCallback(async () => {
    for (const c of stateRef.current.cells) {
      if (c.type === 'code') await runCell(c.id)
    }
  }, [runCell])

  const interrupt = useCallback(() => kernel.interrupt(), [kernel])

  const handleExport = useCallback(() => {
    const text = _toIpynb(stateRef.current.cells)
    _download(`step-${step.id || 'notebook'}.ipynb`, text)
  }, [step.id])

  const handleSnapshot = useCallback(() => {
    const label = (stateRef.current.cells[0]?.source.split('\n')[0] || '')
      .slice(0, 40)
    const snap: Snapshot = {
      ts: Date.now(), label,
      cells: stateRef.current.cells.map((c) => ({ ...c })),
    }
    dispatch({ type: 'save-snapshot', snapshot: snap })
    toast.success('Снимок сохранён')
  }, [])

  const restoreSnapshot = useCallback((index: number) => {
    const snap = stateRef.current.snapshots[index]
    if (!snap) return
    dispatch({ type: 'replace-cells', cells: snap.cells })
    toast.success('Снимок восстановлен')
  }, [])

  const explainError = useCallback((error: string) => {
    explain.controller.open(step.id, error, null)
  }, [explain, step.id])

  const markDone = async () => {
    try {
      const payload = state.cells.filter((c) => c.type === 'code')
        .map((c) => ({ source: c.source, output: c.output?.stdout ?? '' }))
      const res = await learnApi.saveProgress(step.id, {
        state: 'completed', data: { cells: payload },
      })
      if (res.xp_gain > 0) toast.success(`+${res.xp_gain} XP`)
      onComplete()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Не удалось сохранить')
    }
  }

  // Keyboard: Shift+Enter → run and advance, Ctrl+Enter → run in place.
  // Capture phase so Monaco's internal Enter handler doesn't insert a newline
  // before we get a chance to intercept — critical for markdown cells where
  // the language is 'markdown' and Monaco has no default Shift+Enter binding.
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key !== 'Enter') return
      const target = e.target as HTMLElement | null
      const inEditor = target?.closest?.('.monaco-editor') != null
      if (!inEditor) return
      const selId = stateRef.current.selectedId
      if (!selId) return
      if (e.shiftKey) {
        e.preventDefault()
        e.stopPropagation()
        runAndAdvance(selId)
      } else if (e.ctrlKey || e.metaKey) {
        e.preventDefault()
        e.stopPropagation()
        runCell(selId)
      }
    }
    document.addEventListener('keydown', handler, true)
    return () => document.removeEventListener('keydown', handler, true)
  }, [runAndAdvance, runCell])

  const busy = kernel.state.status === 'busy' ||
    state.cells.some((c) => c.running)

  const snapshots = useMemo(
    () => state.snapshots.map((s) => ({ ts: s.ts, label: s.label })),
    [state.snapshots],
  )

  return (
    <div className="space-y-3">
      <div className={`notebook-wrapper ${state.collapsed ? 'collapsed' : ''}`}>
        <NotebookToolbar
          state={kernel.state}
          collapsed={state.collapsed}
          showLineNumbers={state.showLineNumbers}
          busy={busy}
          canInterrupt={kernel.canInterrupt}
          snapshots={snapshots}
          onAddCode={() => insertBelow(state.selectedId, 'code')}
          onAddText={() => insertBelow(state.selectedId, 'markdown')}
          onRunAll={runAll}
          onInterrupt={interrupt}
          onRestart={() => kernel.restart()}
          onToggleCollapse={() => dispatch({ type: 'collapse-all' })}
          onToggleLineNumbers={() => dispatch({ type: 'toggle-line-numbers' })}
          onExport={handleExport}
          onDeleteSnapshot={(i) => dispatch({ type: 'drop-snapshot', index: i })}
          onSnapshot={handleSnapshot}
          onRestoreSnapshot={restoreSnapshot}
        />
        <div className={`nb-container ${state.collapsed ? 'collapsed' : ''}`}
          role="list">
          {state.cells.length === 0 && (
            <div className="nb-empty">
              Ячеек нет — добавьте первую через «+ Код» или «+ Текст».
            </div>
          )}
          {state.cells.map((cell, idx) => (
            <Cell
              key={cell.id}
              cell={cell}
              index={idx}
              total={state.cells.length}
              selected={cell.id === state.selectedId}
              showLineNumbers={state.showLineNumbers}
              dragTargetBefore={state.dragHint?.id === cell.id &&
                state.dragHint?.position === 'before' &&
                state.draggingId !== cell.id}
              dragTargetAfter={state.dragHint?.id === cell.id &&
                state.dragHint?.position === 'after' &&
                state.draggingId !== cell.id}
              onSelect={() => dispatch({ type: 'select', id: cell.id })}
              onChangeSource={(v) => dispatch({
                type: 'update-source', id: cell.id, value: v,
              })}
              onRun={() => runCell(cell.id)}
              onRunAndAdvance={() => runAndAdvance(cell.id)}
              onInterrupt={kernel.canInterrupt ? interrupt : undefined}
              onDelete={() => dispatch({ type: 'delete', id: cell.id })}
              onMoveUp={() => dispatch({ type: 'move', id: cell.id, dir: -1 })}
              onMoveDown={() => dispatch({ type: 'move', id: cell.id, dir: 1 })}
              onSetType={(t) => dispatch({
                type: 'set-type', id: cell.id, cellType: t,
              })}
              onToggleMarkdownEdit={() => dispatch({
                type: 'toggle-md-edit', id: cell.id,
              })}
              onToggleOutput={() => dispatch({
                type: 'toggle-output', id: cell.id,
              })}
              onExplainError={explainError}
              onDragStartCell={() => dispatch({
                type: 'drag-start', id: cell.id,
              })}
              onDragOverCell={(pos) => dispatch({
                type: 'drag-over', id: cell.id, position: pos,
              })}
              onDropCell={() => dispatch({ type: 'drop-cell' })}
              onDragEndCell={() => dispatch({ type: 'drag-end' })}
            />
          ))}
        </div>
      </div>
      <div className="flex justify-end">
        <Button onClick={markDone} disabled={alreadyDone}>
          {alreadyDone ? 'Завершено' : 'Завершить шаг'}
        </Button>
      </div>
      {explain.element}
    </div>
  )
}
