import { useEffect, useReducer } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { learnApi, type SubmissionView } from '@/src/lib/learnApi'
import { Button } from '@/src/components/ui/button'
import { Textarea } from '@/src/components/ui/textarea'
import { Badge } from '@/src/components/ui/badge'
import { Card, CardContent } from '@/src/components/ui/card'
import { Skeleton } from '@/src/components/ui/skeleton'
import { toast } from 'sonner'
import ReviewThread from '@/src/components/learn/ReviewThread'

function _codeContent(content: Record<string, unknown>): string | null {
  const code = content.code
  return typeof code === 'string' ? code : null
}

function _notesContent(content: Record<string, unknown>): string | null {
  const notes = content.notes
  return typeof notes === 'string' ? notes : null
}

interface ReviewState {
  sub: SubmissionView | null
  loading: boolean
  feedback: string
  newComment: string
  working: boolean
}

type Action =
  | { type: 'loaded'; sub: SubmissionView }
  | { type: 'load-failed' }
  | { type: 'set-feedback'; value: string }
  | { type: 'set-comment'; value: string }
  | { type: 'working'; value: boolean }

const _initial: ReviewState = {
  sub: null, loading: true, feedback: '', newComment: '', working: false,
}

function _reduce(state: ReviewState, action: Action): ReviewState {
  switch (action.type) {
    case 'loaded': return { ...state, sub: action.sub, loading: false }
    case 'load-failed': return { ...state, loading: false }
    case 'set-feedback': return { ...state, feedback: action.value }
    case 'set-comment': return { ...state, newComment: action.value }
    case 'working': return { ...state, working: action.value }
  }
}

export default function MentorReviewDetail() {
  const { id } = useParams()
  const navigate = useNavigate()
  const [state, dispatch] = useReducer(_reduce, _initial)
  const { sub, loading, feedback, newComment, working } = state

  const load = async () => {
    if (!id) return
    try {
      const data = await learnApi.mentorSubmission(Number(id))
      dispatch({ type: 'loaded', sub: data })
    } catch (e) {
      dispatch({ type: 'load-failed' })
      toast.error(e instanceof Error ? e.message : 'Не удалось загрузить')
    }
  }

  useEffect(() => { load() }, [id])

  const decide = async (status: 'approved' | 'rejected') => {
    if (!id) return
    dispatch({ type: 'working', value: true })
    try {
      await learnApi.mentorDecide(Number(id), status, feedback || null)
      toast.success(status === 'approved' ? 'Работа принята' : 'Отправлено на доработку')
      navigate('/learn/mentor')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка')
    } finally {
      dispatch({ type: 'working', value: false })
    }
  }

  const addComment = async () => {
    if (!id || !newComment.trim()) return
    try {
      await learnApi.mentorAddComment(Number(id), newComment, null, null)
      dispatch({ type: 'set-comment', value: '' })
      await load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка')
    }
  }

  if (loading) {
    return <div className="p-6"><Skeleton className="h-[400px]" /></div>
  }
  if (!sub) return null

  const code = _codeContent(sub.content)
  const notes = _notesContent(sub.content)

  return (
    <div className="p-6 max-w-5xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">{sub.step_title}</h1>
          <p className="text-sm text-muted-foreground">
            От: {sub.user_name ?? sub.user_id} ·
            {' '}{new Date(sub.created_at).toLocaleString('ru')}
          </p>
        </div>
        <Badge>{sub.status}</Badge>
      </div>

      {code && (
        <Card>
          <CardContent className="p-4">
            <p className="text-sm font-medium mb-2">Код студента</p>
            <pre className="text-xs bg-muted p-3 rounded overflow-auto max-h-96 whitespace-pre-wrap text-foreground">
              {code}
            </pre>
          </CardContent>
        </Card>
      )}

      {notes && (
        <Card>
          <CardContent className="p-4">
            <p className="text-sm font-medium mb-2">Комментарий студента</p>
            <p className="text-sm whitespace-pre-wrap">{notes}</p>
          </CardContent>
        </Card>
      )}

      {sub.auto_grade_result && (
        <Card>
          <CardContent className="p-4">
            <p className="text-sm font-medium mb-2">Автопроверка</p>
            <pre className="text-xs bg-muted p-3 rounded overflow-auto text-foreground">
              {JSON.stringify(sub.auto_grade_result, null, 2)}
            </pre>
          </CardContent>
        </Card>
      )}

      <Card>
        <CardContent className="p-0 h-[420px]">
          <ReviewThread submissionId={sub.id} canResolve />
        </CardContent>
      </Card>

      {sub.comments && sub.comments.length > 0 && (
        <Card>
          <CardContent className="p-4 space-y-2">
            <p className="text-sm font-medium">Комментарии ревью</p>
            {sub.comments.map((c) => (
              <div key={c.id} className="border-l-2 border-primary pl-3 py-1">
                <p className="text-xs text-muted-foreground">
                  {c.author_name ?? c.author_id ?? 'Гость'} ·
                  {' '}{new Date(c.created_at).toLocaleString('ru')}
                </p>
                <p className="text-sm whitespace-pre-wrap">{c.body}</p>
              </div>
            ))}
          </CardContent>
        </Card>
      )}

      <div className="space-y-2">
        <label htmlFor="review-inline-comment" className="text-sm font-medium">
          Inline-комментарий (опц.)
        </label>
        <Textarea
          id="review-inline-comment"
          rows={3}
          value={newComment}
          onChange={(e) => dispatch({ type: 'set-comment', value: e.target.value })}
          placeholder="Напишите замечание…"
        />
        <div className="flex justify-end">
          <Button variant="outline" size="sm" onClick={addComment} disabled={!newComment.trim()}>
            Добавить комментарий
          </Button>
        </div>
      </div>

      <div className="space-y-2">
        <label htmlFor="review-feedback" className="text-sm font-medium">
          Итоговый фидбек студенту
        </label>
        <Textarea
          id="review-feedback"
          rows={4}
          value={feedback}
          onChange={(e) => dispatch({ type: 'set-feedback', value: e.target.value })}
          placeholder="Краткое резюме ревью, что исправить или что получилось."
        />
      </div>

      <div className="flex gap-3 justify-end">
        <Button variant="outline" onClick={() => decide('rejected')} disabled={working}>
          На доработку
        </Button>
        <Button onClick={() => decide('approved')} disabled={working}>
          Принять
        </Button>
      </div>
    </div>
  )
}
