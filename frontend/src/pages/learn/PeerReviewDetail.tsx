import { useEffect, useMemo, useReducer } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { ArrowLeft, Loader2, Send } from 'lucide-react'
import { Button } from '@/src/components/ui/button'
import { Textarea } from '@/src/components/ui/textarea'
import { learnExtApi, type PeerAssignment } from '@/src/lib/learnApiExt'
import { toast } from 'sonner'

const DEFAULT_RUBRIC = [
  { key: 'correctness', label: 'Корректность решения', max: 5 },
  { key: 'readability', label: 'Читаемость кода', max: 5 },
  { key: 'design', label: 'Архитектура/дизайн', max: 5 },
]

interface State {
  assignment: PeerAssignment | null
  loading: boolean
  submitting: boolean
  scores: Record<string, number>
  feedback: string
}

type Action =
  | { type: 'loaded'; assignment: PeerAssignment }
  | { type: 'score'; key: string; value: number }
  | { type: 'feedback'; value: string }
  | { type: 'submitting'; value: boolean }

const _initial: State = {
  assignment: null, loading: true, submitting: false,
  scores: {}, feedback: '',
}

function _reduce(state: State, action: Action): State {
  switch (action.type) {
    case 'loaded': return { ...state, assignment: action.assignment, loading: false }
    case 'score': return {
      ...state, scores: { ...state.scores, [action.key]: action.value },
    }
    case 'feedback': return { ...state, feedback: action.value }
    case 'submitting': return { ...state, submitting: action.value }
  }
}

export default function PeerReviewDetailPage() {
  const { id } = useParams()
  const assignmentId = Number(id)
  const navigate = useNavigate()
  const [state, dispatch] = useReducer(_reduce, _initial)

  useEffect(() => {
    (async () => {
      try {
        const items = await learnExtApi.peerQueue()
        const a = items.find((x) => x.id === assignmentId)
        if (a) dispatch({ type: 'loaded', assignment: a })
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Не удалось загрузить задание')
      }
    })()
  }, [assignmentId])

  const canSubmit = useMemo(() => {
    if (state.feedback.trim().length < 20) return false
    return DEFAULT_RUBRIC.every((r) => (state.scores[r.key] ?? 0) > 0)
  }, [state.feedback, state.scores])

  const submit = async () => {
    if (!canSubmit) return
    dispatch({ type: 'submitting', value: true })
    try {
      await learnExtApi.peerSubmit(assignmentId, state.scores, state.feedback)
      toast.success('Ревью отправлено')
      navigate('/learn/peer')
    } catch (e) {
      dispatch({ type: 'submitting', value: false })
      toast.error(e instanceof Error ? e.message : 'Ошибка отправки')
    }
  }

  if (state.loading) {
    return <div className="p-8 text-sm text-muted-foreground">Загрузка…</div>
  }
  if (!state.assignment) {
    return <div className="p-8">Задание не найдено</div>
  }

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
      <Button variant="ghost" onClick={() => navigate('/learn/peer')} size="sm">
        <ArrowLeft className="w-4 h-4 mr-1" /> К очереди
      </Button>

      <header>
        <h1 className="text-xl font-semibold">{state.assignment.step_title}</h1>
        <p className="text-sm text-muted-foreground">
          Оцените работу коллеги по рубрике. Минимум 20 символов фидбэка.
        </p>
      </header>

      <div className="rounded-lg border border-border p-4 text-xs text-muted-foreground">
        Работа на проверку загрузится в отдельном окне предпросмотра.
        Подробный просмотр отправки — в разделе «Мои отправки» у ментора.
      </div>

      <section className="space-y-3">
        {DEFAULT_RUBRIC.map((r) => (
          <div key={r.key} className="flex items-center gap-3">
            <span className="min-w-[220px] text-sm">{r.label}</span>
            <div className="flex gap-1">
              {Array.from({ length: r.max }, (_, i) => i + 1).map((n) => {
                const active = (state.scores[r.key] ?? 0) >= n
                return (
                  <button
                    type="button"
                    key={n}
                    onClick={() => dispatch({ type: 'score', key: r.key, value: n })}
                    className={
                      'w-8 h-8 rounded border text-sm font-medium transition-colors ' +
                      (active
                        ? 'bg-sky-500 text-white border-sky-500'
                        : 'bg-background border-border hover:bg-muted/30')
                    }
                  >
                    {n}
                  </button>
                )
              })}
            </div>
          </div>
        ))}
      </section>

      <Textarea
        rows={6}
        placeholder="Что сделано хорошо, что можно улучшить, конкретные рекомендации…"
        value={state.feedback}
        onChange={(e) => dispatch({ type: 'feedback', value: e.target.value })}
      />

      <Button onClick={submit} disabled={!canSubmit || state.submitting}>
        {state.submitting ? (
          <Loader2 className="w-4 h-4 mr-2 animate-spin" />
        ) : (
          <Send className="w-4 h-4 mr-2" />
        )}
        Отправить ревью
      </Button>
    </div>
  )
}
