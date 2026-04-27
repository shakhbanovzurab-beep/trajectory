import { useEffect, useReducer, useRef } from 'react'
import { Loader2, CheckCircle2, XCircle, Timer } from 'lucide-react'
import { Button } from '@/src/components/ui/button'
import { learnExtApi, type GraderJob } from '@/src/lib/learnApiExt'
import { toast } from 'sonner'

interface State {
  jobId: number | null
  job: GraderJob | null
  submitting: boolean
}

type Action =
  | { type: 'submit-start' }
  | { type: 'submit-ok'; jobId: number }
  | { type: 'submit-fail' }
  | { type: 'poll'; job: GraderJob }
  | { type: 'reset' }

const _initial: State = { jobId: null, job: null, submitting: false }

function _reduce(state: State, action: Action): State {
  switch (action.type) {
    case 'submit-start': return { ..._initial, submitting: true }
    case 'submit-ok': return { jobId: action.jobId, job: null, submitting: false }
    case 'submit-fail': return { ..._initial }
    case 'poll': return { ...state, job: action.job }
    case 'reset': return { ..._initial }
  }
}

interface Props {
  stepId: number
  language: 'python' | 'sql'
  code: string
  stdin?: string | null
}

export default function AutograderPanel({ stepId, language, code, stdin = null }: Props) {
  const [state, dispatch] = useReducer(_reduce, _initial)
  const pollTimer = useRef<number | null>(null)

  const submit = async () => {
    dispatch({ type: 'submit-start' })
    try {
      const res = await learnExtApi.gradeSubmit(stepId, code, language, stdin)
      dispatch({ type: 'submit-ok', jobId: res.job_id })
    } catch (e) {
      dispatch({ type: 'submit-fail' })
      toast.error(e instanceof Error ? e.message : 'Сервер недоступен')
    }
  }

  useEffect(() => {
    if (!state.jobId) return
    const id = state.jobId
    const poll = async () => {
      try {
        const job = await learnExtApi.gradeStatus(id)
        dispatch({ type: 'poll', job })
        if (job.status === 'queued' || job.status === 'running') {
          pollTimer.current = window.setTimeout(poll, 1000)
        }
      } catch {
        pollTimer.current = window.setTimeout(poll, 3000)
      }
    }
    poll()
    return () => {
      if (pollTimer.current) window.clearTimeout(pollTimer.current)
    }
  }, [state.jobId])

  const job = state.job
  const verdict = job?.verdict
  const passed = verdict?.passed === true
  const running = job && (job.status === 'queued' || job.status === 'running')

  return (
    <div className="rounded-md border border-border bg-muted/20 p-3 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-medium text-muted-foreground">
          Серверная проверка (Docker-sandbox)
        </span>
        <Button
          size="sm"
          onClick={submit}
          disabled={state.submitting || !!running || !code.trim()}
        >
          {state.submitting || running ? (
            <Loader2 className="w-3.5 h-3.5 mr-1 animate-spin" />
          ) : null}
          Отправить на проверку
        </Button>
      </div>

      {running && (
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <Timer className="w-3.5 h-3.5" /> Статус: {job.status}
        </div>
      )}

      {job && job.status === 'done' && (
        <div className="space-y-2">
          <div className="flex items-center gap-2 text-sm">
            {passed ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-500" />
            ) : (
              <XCircle className="w-4 h-4 text-rose-500" />
            )}
            <span className={passed ? 'text-emerald-700 dark:text-emerald-400' : 'text-rose-600'}>
              {verdict?.reason ?? (passed ? 'Принято' : 'Не принято')}
            </span>
            {job.runtime_ms != null && (
              <span className="ml-auto text-xs text-muted-foreground tabular-nums">
                {job.runtime_ms} мс
              </span>
            )}
          </div>
          {job.stdout && (
            <pre className="rounded bg-background text-xs p-2 overflow-auto max-h-40
              whitespace-pre-wrap">{job.stdout}</pre>
          )}
          {job.stderr && (
            <pre className="rounded bg-rose-500/10 text-xs p-2 text-rose-600
              overflow-auto max-h-40 whitespace-pre-wrap">{job.stderr}</pre>
          )}
        </div>
      )}
    </div>
  )
}
