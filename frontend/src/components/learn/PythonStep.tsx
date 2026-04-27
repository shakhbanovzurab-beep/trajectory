import { useEffect, useReducer, useRef, useState } from 'react'
import InlineCodeEditor from '@/src/components/learn/InlineCodeEditor'
import RunBar from '@/src/components/learn/shared/RunBar'
import VerdictBanner from '@/src/components/learn/shared/VerdictBanner'
import PythonOutput from '@/src/components/learn/PythonOutput'
import AutograderPanel from '@/src/components/learn/AutograderPanel'
import { loadPyodideOnce, runRich, runTests, type RichRunResult } from '@/src/lib/pyodide'
import { learnApi, type LearnStep } from '@/src/lib/learnApi'
import { toast } from 'sonner'

interface State {
  code: string
  running: boolean
  submitting: boolean
  loadingRuntime: boolean
  result: RichRunResult | null
  verdict: { passed: boolean; message: string | null } | null
}

type Action =
  | { type: 'code'; value: string }
  | { type: 'running'; value: boolean }
  | { type: 'submitting'; value: boolean }
  | { type: 'loading'; value: boolean }
  | { type: 'result'; value: RichRunResult }
  | { type: 'verdict'; value: { passed: boolean; message: string | null } }
  | { type: 'reset'; code: string }

function _init(step: LearnStep): State {
  const starter = typeof step.content.starter_code === 'string'
    ? step.content.starter_code : ''
  return {
    code: starter,
    running: false, submitting: false, loadingRuntime: false,
    result: null, verdict: null,
  }
}

function _reduce(state: State, action: Action): State {
  switch (action.type) {
    case 'code': return { ...state, code: action.value }
    case 'running': return { ...state, running: action.value, verdict: null }
    case 'submitting': return { ...state, submitting: action.value }
    case 'loading': return { ...state, loadingRuntime: action.value }
    case 'result': return { ...state, running: false, result: action.value }
    case 'verdict': return { ...state, submitting: false, verdict: action.value }
    case 'reset': return {
      ..._init({ content: { starter_code: action.code } } as LearnStep),
      code: action.code,
    }
  }
}

function _packages(content: Record<string, unknown>): string[] {
  const raw = content.packages
  if (!Array.isArray(raw)) return []
  return raw.filter((x): x is string => typeof x === 'string')
}

export default function PythonStep({
  step, onComplete,
}: { step: LearnStep; onComplete: () => void }) {
  const [state, dispatch] = useReducer(_reduce, step, _init)
  const hint = typeof step.content.hint === 'string' ? step.content.hint : null
  const tests = typeof step.content.tests === 'string' ? step.content.tests : ''
  const expected = typeof step.content.expected_output === 'string'
    ? step.content.expected_output : ''
  const starter = typeof step.content.starter_code === 'string'
    ? step.content.starter_code : ''
  const packages = _packages(step.content)
  const alreadyDone = step.progress?.state === 'completed'

  const run = async () => {
    dispatch({ type: 'running', value: true })
    try {
      dispatch({ type: 'loading', value: true })
      const pyodide = await loadPyodideOnce()
      dispatch({ type: 'loading', value: false })
      const result = await runRich(pyodide, state.code, packages)
      dispatch({ type: 'result', value: result })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка запуска')
      dispatch({ type: 'running', value: false })
    } finally {
      dispatch({ type: 'loading', value: false })
    }
  }

  const submit = async () => {
    dispatch({ type: 'submitting', value: true })
    try {
      const pyodide = await loadPyodideOnce()
      let passed = false
      let message: string | null = null
      if (tests) {
        const outcome = await runTests(pyodide, state.code, tests, packages)
        passed = outcome.passed
        message = outcome.error || (passed
          ? null
          : outcome.tests.filter((t) => !t.passed)
              .map((t) => `${t.name}: ${t.message}`).join('\n'))
      } else {
        const outcome = await runRich(pyodide, state.code, packages)
        dispatch({ type: 'result', value: outcome })
        if (expected) {
          passed = outcome.stdout.trim() === expected.trim()
          message = passed ? null : `Ожидался вывод:\n${expected.trim()}`
        } else if (outcome.error) {
          passed = false
          message = 'Выполнение упало с ошибкой — исправьте и повторите.'
        } else {
          const hasOutput = Boolean(outcome.stdout.trim() ||
            outcome.images.length > 0 || outcome.html || outcome.reprText)
          passed = hasOutput
          message = hasOutput
            ? null
            : 'Код выполнился, но ничего не вывел — добавьте `print(...)` или график.'
        }
      }
      dispatch({ type: 'verdict', value: { passed, message } })
      const progress = await learnApi.submitCode(
        step.id, state.code, passed, { message: message ?? '' },
      )
      if (passed) {
        if (progress.xp_gain > 0) toast.success(`+${progress.xp_gain} XP`)
        onComplete()
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка проверки')
      dispatch({ type: 'submitting', value: false })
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
          uppercase tracking-wider text-muted-foreground bg-muted/40
          border-b border-border">
          <span className="font-semibold">Код</span>
          <span className="font-mono">PYTHON</span>
        </div>
        <InlineCodeEditor
          value={state.code}
          onChange={(v) => dispatch({ type: 'code', value: v })}
          language="python"
          height="260px"
          readOnly={alreadyDone}
        />
        <RunBar
          hint={hint}
          hintWidth={Math.max(280, containerWidth - 32)}
          onReset={() => dispatch({ type: 'reset', code: starter })}
          onRun={run}
          onSubmit={submit}
          running={state.running || state.loadingRuntime}
          submitting={state.submitting}
          submitDisabled={alreadyDone}
        />
      </div>
      {state.loadingRuntime && (
        <p className="text-xs text-muted-foreground px-1">
          Загружаем Python-среду (первый запуск ≈ 20 МБ, один раз за сессию)…
        </p>
      )}
      {state.result && <PythonOutput result={state.result} />}
      {state.verdict && (
        <VerdictBanner
          passed={state.verdict.passed}
          message={state.verdict.message}
        />
      )}
      <AutograderPanel stepId={step.id} language="python" code={state.code} />
    </div>
  )
}
