import { useEffect, useState } from 'react'
import { Button } from '@/src/components/ui/button'
import { Textarea } from '@/src/components/ui/textarea'
import { Badge } from '@/src/components/ui/badge'
import { learnApi, type SubmissionView } from '@/src/lib/learnApi'
import type { LearnStep } from '@/src/lib/learnApi'
import { toast } from 'sonner'
import { Clock, CheckCircle2, XCircle } from 'lucide-react'

interface Props {
  step: LearnStep
  onComplete: () => void
}

function _rubric(content: Record<string, unknown>): string[] {
  const raw = content.rubric
  if (!Array.isArray(raw)) return []
  return raw.filter((x): x is string => typeof x === 'string')
}

function _statusBadge(status: string) {
  if (status === 'approved') {
    return <Badge className="bg-green-500/20 text-green-700 dark:text-green-300">
      <CheckCircle2 className="w-3 h-3 mr-1" />Принято</Badge>
  }
  if (status === 'rejected') {
    return <Badge variant="destructive">
      <XCircle className="w-3 h-3 mr-1" />На доработку</Badge>
  }
  return <Badge variant="secondary">
    <Clock className="w-3 h-3 mr-1" />На ревью</Badge>
}

export default function ProjectStep({ step, onComplete }: Props) {
  const [notes, setNotes] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [submissions, setSubmissions] = useState<SubmissionView[]>([])
  const desc = typeof step.content.description === 'string' ? step.content.description : ''
  const rubric = _rubric(step.content)
  const alreadyApproved = submissions.some((s) => s.status === 'approved')

  const refresh = async () => {
    try {
      const list = await learnApi.stepSubmissions(step.id)
      setSubmissions(list)
    } catch { /* noop */ }
  }

  useEffect(() => { refresh() }, [step.id])

  const submit = async () => {
    setSubmitting(true)
    try {
      await learnApi.submitProject(step.id, notes || null, null)
      toast.success('Работа отправлена на ревью')
      setNotes('')
      await refresh()
      if (alreadyApproved) onComplete()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Ошибка отправки')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="space-y-4">
      {desc && (
        <div className="p-4 rounded-md border bg-card">
          <p className="font-medium mb-2">Задание</p>
          <p className="text-sm text-muted-foreground whitespace-pre-wrap">{desc}</p>
        </div>
      )}
      {rubric.length > 0 && (
        <div className="p-4 rounded-md border bg-card">
          <p className="font-medium mb-2">Критерии оценки</p>
          <ul className="list-disc pl-5 space-y-1 text-sm text-muted-foreground">
            {rubric.map((r) => <li key={r}>{r}</li>)}
          </ul>
        </div>
      )}
      <div className="space-y-2">
        <label htmlFor="project-notes" className="text-sm font-medium">
          Комментарий к работе
        </label>
        <Textarea
          id="project-notes"
          rows={5}
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Расскажите о решении, подходе, что пробовали…"
          disabled={alreadyApproved}
        />
        <p className="text-xs text-muted-foreground">
          Файл проекта загрузите отдельно в когорт-чат; в MVP наставник берёт работу оттуда.
        </p>
      </div>
      <div className="flex justify-end">
        <Button onClick={submit} disabled={submitting || alreadyApproved}>
          {submitting ? 'Отправка…' : alreadyApproved ? 'Работа принята' : 'Отправить на ревью'}
        </Button>
      </div>
      {submissions.length > 0 && (
        <div className="space-y-2">
          <p className="font-medium text-sm">Ваши сдачи</p>
          {submissions.map((s) => (
            <div key={s.id} className="p-3 rounded border">
              <div className="flex items-center justify-between mb-2">
                <span className="text-xs text-muted-foreground">
                  {new Date(s.created_at).toLocaleString('ru')}
                </span>
                {_statusBadge(s.status)}
              </div>
              {s.mentor_feedback && (
                <p className="text-sm whitespace-pre-wrap">{s.mentor_feedback}</p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
