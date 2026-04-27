import { useEffect, useReducer, useRef, useState } from 'react'
import InlineCodeEditor from '@/src/components/learn/InlineCodeEditor'
import RunBar from '@/src/components/learn/shared/RunBar'
import VerdictBanner from '@/src/components/learn/shared/VerdictBanner'
import AutograderPanel from '@/src/components/learn/AutograderPanel'
import { learnApi, type LearnStep } from '@/src/lib/learnApi'
import { registerSqlCompletion } from '@/src/lib/sqlCompletion'
import { toast } from 'sonner'

interface QueryResult {
  columns: string[]
  rows: unknown[][]
  row_count: number
  truncated: boolean
  message?: string
}

interface State {
  query: string
  running: boolean
  submitting: boolean
  result: QueryResult | null
  error: string | null
  verdict: { passed: boolean; message: string | null } | null
}

type Action =
  | { type: 'query'; value: string }
  | { type: 'running'; value: boolean }
  | { type: 'submitting'; value: boolean }
  | { type: 'result'; value: QueryResult }
  | { type: 'error'; value: string }
  | { type: 'verdict'; value: { passed: boolean; message: string | null } }
  | { type: 'reset'; value: string }

function _init(step: LearnStep): State {
  const starter = typeof step.content.starter_query === 'string'
    ? step.content.starter_query : ''
  return {
    query: starter,
    running: false, submitting: false,
    result: null, error: null, verdict: null,
  }
}

function _reduce(state: State, action: Action): State {
  switch (action.type) {
    case 'query': return { ...state, query: action.value }
    case 'running': return { ...state, running: action.value, error: null, verdict: null }
    case 'submitting': return { ...state, submitting: action.value }
    case 'result': return { ...state, running: false, result: action.value, error: null }
    case 'error': return { ...state, running: false, submitting: false, error: action.value, result: null }
    case 'verdict': return { ...state, submitting: false, verdict: action.value }
    case 'reset': return _init({ content: { starter_query: action.value } } as LearnStep)
  }
}

function _formatCell(value: unknown): React.ReactNode {
  if (value === null || value === undefined) {
    return <span className="italic text-muted-foreground">NULL</span>
  }
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  if (typeof value === 'number' || typeof value === 'string') return String(value)
  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

function ResultTable({ result }: { result: QueryResult }) {
  if (result.columns.length === 0) {
    return (
      <p className="text-sm text-muted-foreground italic px-1">
        {result.message ?? 'Строки не вернулись'}
      </p>
    )
  }
  return (
    <div className="rounded-xl border border-border overflow-x-auto">
      <table className="min-w-full text-sm">
        <thead className="bg-muted/40">
          <tr>
            {result.columns.map((c) => (
              <th key={c} className="text-left px-4 py-2.5 font-semibold border-b border-border">
                {c}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {result.rows.map((row, rIdx) => (
            <tr key={rIdx} className="hover:bg-muted/30 border-t border-border/50">
              {row.map((cell, cIdx) => (
                <td
                  key={`${result.columns[cIdx]}-${rIdx}`}
                  className="px-4 py-1.5 font-mono text-xs"
                >
                  {_formatCell(cell)}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <div className="px-4 py-2 text-xs text-muted-foreground border-t border-border">
        {result.row_count} {result.truncated ? 'строк (обрезано до лимита)' : 'строк'}
      </div>
    </div>
  )
}

export default function SqlStep({
  step, onComplete,
}: { step: LearnStep; onComplete: () => void }) {
  const [state, dispatch] = useReducer(_reduce, step, _init)
  const hint = typeof step.content.hint === 'string' ? step.content.hint : null
  const starter = typeof step.content.starter_query === 'string'
    ? step.content.starter_query : ''
  const expected = step.content.expected_rows
  const hasAutograde = Array.isArray(expected)
  const alreadyDone = step.progress?.state === 'completed'

  const run = async () => {
    if (!state.query.trim()) return
    dispatch({ type: 'running', value: true })
    try {
      const r = await learnApi.runSql(step.id, state.query)
      dispatch({ type: 'result', value: r })
    } catch (e) {
      dispatch({ type: 'error', value: e instanceof Error ? e.message : 'Ошибка' })
    }
  }

  const submit = async () => {
    dispatch({ type: 'submitting', value: true })
    try {
      if (hasAutograde) {
        const r = await learnApi.submitSql(step.id, state.query)
        dispatch({ type: 'result', value: r.result })
        dispatch({
          type: 'verdict',
          value: { passed: r.grade.passed, message: r.grade.reason ?? null },
        })
        if (r.grade.passed) {
          toast.success(`+${r.progress.xp_gain ?? 0} XP`)
          onComplete()
        }
        return
      }
      // No expected_rows set — treat any successful query with rows as passing.
      const result = await learnApi.runSql(step.id, state.query)
      dispatch({ type: 'result', value: result })
      const passed = result.row_count > 0 || result.columns.length > 0
      dispatch({
        type: 'verdict',
        value: {
          passed,
          message: passed
            ? null
            : 'Запрос выполнен, но строк не вернулось.',
        },
      })
      if (passed) {
        const progress = await learnApi.saveProgress(step.id, {
          state: 'completed',
          data: { query_len: state.query.length },
        })
        if (progress.xp_gain > 0) toast.success(`+${progress.xp_gain} XP`)
        onComplete()
      }
    } catch (e) {
      dispatch({ type: 'error', value: e instanceof Error ? e.message : 'Ошибка' })
    }
  }

  const containerRef = useRef<HTMLDivElement | null>(null)
  const [containerWidth, setContainerWidth] = useState<number>(0)
  useEffect(() => {
    const el = containerRef.current
    if (!el || typeof ResizeObserver === 'undefined') return
    const obs = new ResizeObserver(() => setContainerWidth(el.offsetWidth))
    obs.observe(el)
    setContainerWidth(el.offsetWidth)
    return () => obs.disconnect()
  }, [])

  return (
    <div className="space-y-3">
      <div ref={containerRef} className="rounded-xl border border-border overflow-hidden">
        <div className="flex items-center justify-between px-4 py-2 text-xs
          uppercase tracking-wider text-muted-foreground bg-muted/40 border-b border-border">
          <span className="font-semibold">SQL</span>
          <span className="font-mono">POSTGRES</span>
        </div>
        <InlineCodeEditor
          value={state.query}
          onChange={(v) => dispatch({ type: 'query', value: v })}
          language="sql"
          height="200px"
          readOnly={alreadyDone}
          registerCompletion={(m) => registerSqlCompletion(m)}
        />
        <RunBar
          hint={hint}
          hintWidth={Math.max(280, containerWidth - 32)}
          onReset={() => dispatch({ type: 'reset', value: starter })}
          onRun={run}
          onSubmit={submit}
          running={state.running}
          submitting={state.submitting}
          runDisabled={!state.query.trim()}
          submitDisabled={alreadyDone}
        />
      </div>
      {state.error && (
        <div className="rounded-md bg-rose-500/10 text-rose-600 dark:text-rose-400
          text-sm p-3 font-mono whitespace-pre-wrap">
          {state.error}
        </div>
      )}
      {state.result && <ResultTable result={state.result} />}
      {state.verdict && (
        <VerdictBanner
          passed={state.verdict.passed}
          message={state.verdict.message}
        />
      )}
      <AutograderPanel stepId={step.id} language="sql" code={state.query} />
    </div>
  )
}
