import { useEffect, useReducer } from 'react'
import { Link } from 'react-router-dom'
import { ArrowRight, ClipboardList, Clock, CheckCircle2 } from 'lucide-react'
import { Button } from '@/src/components/ui/button'
import { Badge } from '@/src/components/ui/badge'
import { learnExtApi, type PeerAssignment } from '@/src/lib/learnApiExt'
import { toast } from 'sonner'

interface State {
  loading: boolean
  items: PeerAssignment[]
}

type Action =
  | { type: 'loading' }
  | { type: 'loaded'; items: PeerAssignment[] }
  | { type: 'error' }

const _initial: State = { loading: true, items: [] }

function _reduce(state: State, action: Action): State {
  switch (action.type) {
    case 'loading': return { ...state, loading: true }
    case 'loaded': return { loading: false, items: action.items }
    case 'error': return { ...state, loading: false }
  }
}

function _statusBadge(status: string) {
  if (status === 'submitted') return <Badge variant="outline">завершено</Badge>
  if (status === 'in_progress') return <Badge>в работе</Badge>
  return <Badge variant="secondary">ждёт ревью</Badge>
}

function _formatDate(s: string | null) {
  if (!s) return ''
  return new Date(s).toLocaleDateString('ru-RU', {
    day: 'numeric', month: 'short',
  })
}

export default function PeerReviewQueuePage() {
  const [state, dispatch] = useReducer(_reduce, _initial)

  useEffect(() => {
    (async () => {
      try {
        const items = await learnExtApi.peerQueue()
        dispatch({ type: 'loaded', items })
      } catch (e) {
        dispatch({ type: 'error' })
        toast.error(e instanceof Error ? e.message : 'Не удалось загрузить очередь')
      }
    })()
  }, [])

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <header className="flex items-center gap-3">
        <ClipboardList className="w-7 h-7 text-sky-500" />
        <div>
          <h1 className="text-2xl font-semibold">Очередь peer-review</h1>
          <p className="text-sm text-muted-foreground">
            Работы коллег ждут вашей оценки по рубрике.
          </p>
        </div>
      </header>

      {state.loading ? (
        <div className="text-sm text-muted-foreground">Загрузка…</div>
      ) : state.items.length === 0 ? (
        <div className="rounded-lg border border-dashed border-border p-10 text-center
          text-muted-foreground">
          <CheckCircle2 className="w-8 h-8 mx-auto mb-2 text-emerald-500" />
          Пока ничего не назначено.
        </div>
      ) : (
        <ul className="space-y-3">
          {state.items.map((a) => (
            <li key={a.id} className="flex items-center gap-3 rounded-lg border
              border-border p-4 hover:bg-muted/30 transition-colors">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2">
                  <span className="font-medium truncate">{a.step_title}</span>
                  {_statusBadge(a.status)}
                </div>
                <div className="mt-1 flex items-center gap-3 text-xs text-muted-foreground">
                  <span>назначено {_formatDate(a.assigned_at)}</span>
                  {a.due_at && (
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" /> до {_formatDate(a.due_at)}
                    </span>
                  )}
                  {a.overall_score != null && (
                    <span>оценка: {a.overall_score}/5</span>
                  )}
                </div>
              </div>
              <Button asChild size="sm" variant={a.status === 'submitted' ? 'outline' : 'default'}>
                <Link to={`/learn/peer/${a.id}`}>
                  {a.status === 'submitted' ? 'Просмотр' : 'Оценить'}
                  <ArrowRight className="w-3.5 h-3.5 ml-1" />
                </Link>
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
