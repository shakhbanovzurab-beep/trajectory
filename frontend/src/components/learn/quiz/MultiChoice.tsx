import { useReducer } from 'react'
import { Button } from '@/src/components/ui/button'
import QuestionPrompt from '@/src/components/learn/shared/QuestionPrompt'
import OptionCard, { type OptionState } from '@/src/components/learn/shared/OptionCard'
import VerdictBanner from '@/src/components/learn/shared/VerdictBanner'
import { learnApi, type QuizCheckResult } from '@/src/lib/learnApi'
import type { LearnStep } from '@/src/lib/learnApi'
import { toast } from 'sonner'

interface OptionDef {
  id: string
  text: string
  explanation?: string
}

interface State {
  picks: Set<string>
  submitting: boolean
  result: QuizCheckResult | null
}

type Action =
  | { type: 'toggle'; id: string }
  | { type: 'submitting'; value: boolean }
  | { type: 'result'; value: QuizCheckResult }
  | { type: 'reset' }

function _init(): State {
  return { picks: new Set(), submitting: false, result: null }
}

function _reduce(state: State, action: Action): State {
  switch (action.type) {
    case 'toggle': {
      if (state.result?.passed) return state
      const next = new Set(state.picks)
      if (next.has(action.id)) next.delete(action.id)
      else next.add(action.id)
      return { ...state, picks: next, result: null }
    }
    case 'submitting': return { ...state, submitting: action.value }
    case 'result': return { ...state, submitting: false, result: action.value }
    case 'reset': return _init()
  }
}

function _parseOptions(content: Record<string, unknown>): OptionDef[] {
  const raw = content.options
  if (!Array.isArray(raw)) return []
  return raw
    .filter((o): o is OptionDef =>
      typeof o === 'object' && o !== null &&
      typeof (o as OptionDef).id === 'string' &&
      typeof (o as OptionDef).text === 'string')
    .map((o) => ({ id: o.id, text: o.text, explanation: o.explanation }))
}

function _stateFor(
  id: string, picks: Set<string>, result: QuizCheckResult | null,
): OptionState {
  if (result) {
    const v = result.options.find((x) => x.id === id)
    if (v) return v.state
  }
  return picks.has(id) ? 'selected' : 'idle'
}

function _explanation(
  id: string, original: string | undefined, result: QuizCheckResult | null,
): string | undefined {
  if (!result) return original
  return result.options.find((x) => x.id === id)?.explanation ?? original
}

export default function MultiChoice({
  step, onComplete,
}: { step: LearnStep; onComplete: () => void }) {
  const [state, dispatch] = useReducer(_reduce, undefined, _init)
  const options = _parseOptions(step.content)
  const prompt = typeof step.content.prompt === 'string' ? step.content.prompt : ''
  const alreadyDone = step.progress?.state === 'completed'

  const submit = async () => {
    if (state.picks.size === 0) return
    dispatch({ type: 'submitting', value: true })
    try {
      const r = await learnApi.checkQuiz(step.id, {
        picks: Array.from(state.picks),
      })
      dispatch({ type: 'result', value: r })
      if (r.passed) {
        if (r.xp_gain > 0) toast.success(`+${r.xp_gain} XP`)
        onComplete()
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка')
      dispatch({ type: 'submitting', value: false })
    }
  }

  return (
    <div className="space-y-5">
      <QuestionPrompt markdown={prompt} />
      <div className="space-y-2.5">
        {options.map((o) => (
          <OptionCard
            key={o.id}
            kind="checkbox"
            state={_stateFor(o.id, state.picks, state.result)}
            text={o.text}
            explanation={_explanation(o.id, o.explanation, state.result)}
            onToggle={() => dispatch({ type: 'toggle', id: o.id })}
            disabled={alreadyDone || state.result?.passed}
          />
        ))}
      </div>
      <VerdictBanner
        passed={state.result?.passed ?? null}
        message={state.result?.banner ?? null}
        xpGain={state.result?.xp_gain}
      />
      <div className="flex justify-end gap-2">
        {state.result && !state.result.passed && (
          <Button variant="ghost" onClick={() => dispatch({ type: 'reset' })}>
            Попробовать снова
          </Button>
        )}
        <Button
          onClick={submit}
          disabled={state.picks.size === 0 || state.submitting ||
            alreadyDone || state.result?.passed}
        >
          {alreadyDone ? 'Уже сдано'
            : state.submitting ? 'Проверяем…' : 'Проверить'}
        </Button>
      </div>
    </div>
  )
}
