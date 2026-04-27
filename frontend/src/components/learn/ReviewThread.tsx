import { useEffect, useReducer } from 'react'
import { CheckCheck, MessageSquare, Send, Loader2 } from 'lucide-react'
import { Button } from '@/src/components/ui/button'
import { Textarea } from '@/src/components/ui/textarea'
import { learnExtApi, type ReviewComment } from '@/src/lib/learnApiExt'
import { toast } from 'sonner'

interface State {
  comments: ReviewComment[]
  loading: boolean
  draft: string
  replyTo: number | null
  submitting: boolean
}

type Action =
  | { type: 'loaded'; comments: ReviewComment[] }
  | { type: 'append'; comment: ReviewComment }
  | { type: 'update'; comment: ReviewComment }
  | { type: 'draft'; value: string }
  | { type: 'reply-to'; id: number | null }
  | { type: 'submitting'; value: boolean }

const _initial: State = {
  comments: [], loading: true, draft: '', replyTo: null, submitting: false,
}

function _reduce(state: State, action: Action): State {
  switch (action.type) {
    case 'loaded': return { ...state, comments: action.comments, loading: false }
    case 'append': return {
      ...state, comments: [...state.comments, action.comment],
      draft: '', replyTo: null, submitting: false,
    }
    case 'update': return {
      ...state, comments: state.comments.map((c) =>
        c.id === action.comment.id ? action.comment : c,
      ),
    }
    case 'draft': return { ...state, draft: action.value }
    case 'reply-to': return { ...state, replyTo: action.id }
    case 'submitting': return { ...state, submitting: action.value }
  }
}

function _buildTree(comments: ReviewComment[]) {
  const byParent: Record<string, ReviewComment[]> = {}
  comments.forEach((c) => {
    const key = c.parent_id == null ? 'root' : String(c.parent_id)
    byParent[key] = byParent[key] || []
    byParent[key].push(c)
  })
  return byParent
}

interface Props {
  submissionId: number
  canResolve?: boolean
}

export default function ReviewThread({ submissionId, canResolve = false }: Props) {
  const [state, dispatch] = useReducer(_reduce, _initial)

  useEffect(() => {
    (async () => {
      try {
        const comments = await learnExtApi.listComments(submissionId)
        dispatch({ type: 'loaded', comments })
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Не удалось загрузить ревью')
      }
    })()
  }, [submissionId])

  const post = async () => {
    if (!state.draft.trim()) return
    dispatch({ type: 'submitting', value: true })
    try {
      const comment = await learnExtApi.addComment(submissionId, state.draft, {
        parent_id: state.replyTo,
      })
      dispatch({ type: 'append', comment })
    } catch (e) {
      dispatch({ type: 'submitting', value: false })
      toast.error(e instanceof Error ? e.message : 'Ошибка отправки')
    }
  }

  const resolve = async (id: number) => {
    try {
      const updated = await learnExtApi.resolveComment(id)
      dispatch({ type: 'update', comment: updated })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка')
    }
  }

  const tree = _buildTree(state.comments)
  const roots = tree['root'] || []

  const renderNode = (c: ReviewComment): React.ReactElement => {
    const replies = tree[String(c.id)] || []
    return (
      <li key={c.id} className="space-y-2">
        <div className={
          'rounded border p-3 text-sm space-y-1 ' +
          (c.resolved_at ? 'border-emerald-500/30 bg-emerald-500/5' : 'border-border')
        }>
          <div className="flex items-center justify-between text-xs text-muted-foreground">
            <span className="font-medium">{c.author_name ?? 'участник'}</span>
            <span>{new Date(c.created_at).toLocaleString('ru-RU')}</span>
          </div>
          <p className="whitespace-pre-wrap">{c.body}</p>
          <div className="flex items-center gap-2 text-xs">
            <button
              className="text-sky-500 hover:underline"
              onClick={() => dispatch({ type: 'reply-to', id: c.id })}
            >Ответить</button>
            {canResolve && !c.resolved_at && (
              <button
                className="text-emerald-500 hover:underline inline-flex items-center gap-1"
                onClick={() => resolve(c.id)}
              >
                <CheckCheck className="w-3 h-3" /> Разрешить
              </button>
            )}
            {c.resolved_at && (
              <span className="text-emerald-500 inline-flex items-center gap-1">
                <CheckCheck className="w-3 h-3" /> Разрешено
              </span>
            )}
          </div>
        </div>
        {replies.length > 0 && (
          <ul className="pl-4 border-l border-border space-y-2">
            {replies.map((r) => renderNode(r))}
          </ul>
        )}
      </li>
    )
  }

  return (
    <div className="flex flex-col h-full">
      <div className="flex-1 overflow-y-auto p-4 space-y-3">
        <header className="flex items-center gap-2 text-sm font-medium">
          <MessageSquare className="w-4 h-4" /> Обсуждение
        </header>
        {state.loading ? (
          <div className="text-sm text-muted-foreground">Загрузка…</div>
        ) : roots.length === 0 ? (
          <p className="text-sm text-muted-foreground">Пока нет комментариев.</p>
        ) : (
          <ul className="space-y-3">{roots.map((c) => renderNode(c))}</ul>
        )}
      </div>

      <div className="border-t border-border p-3 space-y-2">
        {state.replyTo != null && (
          <div className="text-xs text-muted-foreground">
            Ответ на комментарий #{state.replyTo}{' '}
            <button
              onClick={() => dispatch({ type: 'reply-to', id: null })}
              className="text-sky-500 hover:underline"
            >отменить</button>
          </div>
        )}
        <Textarea
          rows={3}
          placeholder="Комментарий"
          value={state.draft}
          onChange={(e) => dispatch({ type: 'draft', value: e.target.value })}
        />
        <div className="flex justify-end">
          <Button onClick={post} disabled={state.submitting || !state.draft.trim()} size="sm">
            {state.submitting ? (
              <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
            ) : (
              <Send className="w-3.5 h-3.5 mr-1" />
            )}
            Отправить
          </Button>
        </div>
      </div>
    </div>
  )
}
