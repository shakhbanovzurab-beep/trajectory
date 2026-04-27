import { useReducer } from 'react'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import QuestionPrompt from '@/src/components/learn/shared/QuestionPrompt'
import AnswerBanner from '@/src/components/learn/shared/AnswerBanner'
import { learnApi, type QuizCheckResult } from '@/src/lib/learnApi'
import type { LearnStep } from '@/src/lib/learnApi'
import { toast } from 'sonner'

interface State {
  answer: string
  submitting: boolean
  result: QuizCheckResult | null
}

type Action =
  | { type: 'set'; value: string }
  | { type: 'submitting'; value: boolean }
  | { type: 'result'; value: QuizCheckResult }
  | { type: 'reset' }

const _initial: State = { answer: '', submitting: false, result: null }

function _reduce(state: State, action: Action): State {
  switch (action.type) {
    case 'set':
      if (state.result?.passed) return state
      return { ...state, answer: action.value, result: null }
    case 'submitting': return { ...state, submitting: action.value }
    case 'result': return { ...state, submitting: false, result: action.value }
    case 'reset': return _initial
  }
}

export default function TextAnswer({
  step, onComplete,
}: { step: LearnStep; onComplete: () => void }) {
  const [state, dispatch] = useReducer(_reduce, _initial)
  const prompt = typeof step.content.prompt === 'string' ? step.content.prompt : ''
  const placeholder = typeof step.content.placeholder === 'string'
    ? step.content.placeholder : 'Введите ответ'
  const alreadyDone = step.progress?.state === 'completed'

  const submit = async () => {
    if (!state.answer.trim()) return
    dispatch({ type: 'submitting', value: true })
    try {
      const r = await learnApi.checkQuiz(step.id, { answer: state.answer })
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
      <Input
        value={state.answer}
        onChange={(e) => dispatch({ type: 'set', value: e.target.value })}
        placeholder={placeholder}
        disabled={alreadyDone || state.result?.passed}
        onKeyDown={(e) => {
          if (e.key === 'Enter' && !state.submitting) submit()
        }}
        className="text-base"
      />
      {state.result && (
        <AnswerBanner
          tone={state.result.passed ? 'correct' : 'wrong'}
          title={state.result.passed ? 'Ваш ответ правильный' : 'Ответ неверный'}
          body={state.result.banner ?? ''}
        />
      )}
      <div className="flex justify-end gap-2">
        {state.result && !state.result.passed && (
          <Button variant="ghost" onClick={() => dispatch({ type: 'reset' })}>
            Очистить
          </Button>
        )}
        <Button
          onClick={submit}
          disabled={!state.answer.trim() || state.submitting ||
            alreadyDone || state.result?.passed}
        >
          {alreadyDone ? 'Уже сдано'
            : state.submitting ? 'Проверяем…' : 'Проверить'}
        </Button>
      </div>
    </div>
  )
}
