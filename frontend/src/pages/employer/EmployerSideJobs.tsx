import { useCallback, useEffect, useMemo, useReducer } from 'react'
import { Link } from 'react-router-dom'
import { Inbox, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/src/components/ui/button'
import { sideJobApi, SideJob } from '@/src/lib/sideJobApi'
import SideJobRow, { STATUS_LABELS } from '@/src/components/side-jobs/SideJobRow'

const FILTERS = ['all', 'DRAFT', 'PUBLISHED', 'MATCHING', 'IN_PROGRESS', 'REVIEW', 'CLOSED', 'CANCELLED'] as const
type FilterKey = (typeof FILTERS)[number]
const FILTER_LABELS: Record<FilterKey, string> = {
  all: 'Все',
  DRAFT: 'Черновики',
  PUBLISHED: 'Опубликованы',
  MATCHING: 'Подбор',
  IN_PROGRESS: 'В работе',
  REVIEW: 'Проверка',
  CLOSED: 'Завершены',
  CANCELLED: 'Отменены',
}

type State = { jobs: SideJob[]; loading: boolean; checked: Set<string>; filter: FilterKey }
type Action =
  | { type: 'loaded'; jobs: SideJob[] }
  | { type: 'check'; id: string; v: boolean }
  | { type: 'checkAll'; ids: string[] }
  | { type: 'uncheckAll' }
  | { type: 'filter'; f: FilterKey }
  | { type: 'remove'; ids: string[] }
  | { type: 'update'; job: SideJob }

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'loaded': return { ...s, jobs: a.jobs, loading: false }
    case 'check': {
      const c = new Set(s.checked)
      if (a.v) c.add(a.id); else c.delete(a.id)
      return { ...s, checked: c }
    }
    case 'checkAll': return { ...s, checked: new Set(a.ids) }
    case 'uncheckAll': return { ...s, checked: new Set() }
    case 'filter': return { ...s, filter: a.f, checked: new Set() }
    case 'remove': return { ...s, jobs: s.jobs.filter(j => !a.ids.includes(j.id)), checked: new Set() }
    case 'update': return { ...s, jobs: s.jobs.map(j => j.id === a.job.id ? a.job : j) }
    default: return s
  }
}

interface BulkBarProps {
  count: number
  onPublish: () => void
  onCancel: () => void
  onDelete: () => void
  onClear: () => void
}

function BulkBar(props: BulkBarProps) {
  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-50 flex items-center gap-1 bg-foreground text-background rounded-2xl px-2 py-1.5 shadow-xl">
      <span className="text-xs font-medium px-2">Выбрано {props.count}</span>
      <button
        type="button"
        onClick={props.onPublish}
        className="text-xs font-medium px-3 h-8 rounded-xl hover:bg-background/10"
      >
        Опубликовать
      </button>
      <button
        type="button"
        onClick={props.onCancel}
        className="text-xs font-medium px-3 h-8 rounded-xl hover:bg-background/10"
      >
        Отменить
      </button>
      <button
        type="button"
        onClick={props.onDelete}
        className="text-xs font-medium px-3 h-8 rounded-xl text-rose-300 hover:bg-rose-400/15"
      >
        Удалить
      </button>
      <button
        type="button"
        onClick={props.onClear}
        className="text-xs font-medium w-8 h-8 rounded-xl hover:bg-background/10"
        aria-label="Очистить"
      >
        ✕
      </button>
    </div>
  )
}

interface SummaryProps {
  jobs: SideJob[]
}

function Summary({ jobs }: SummaryProps) {
  const inWork = jobs.filter(j => ['MATCHING', 'IN_PROGRESS', 'REVIEW', 'REVISION', 'SUBMITTED'].includes(j.status)).length
  const disputes = jobs.filter(j => ['DISPUTED', 'ARBITRATION'].includes(j.status)).length
  const closed = jobs.filter(j => ['PAID', 'CLOSED', 'RESOLVED'].includes(j.status)).length
  return (
    <div className="grid grid-cols-3 gap-2">
      <SummaryCell label="В работе" value={inWork} dot="bg-amber-500" />
      <SummaryCell label="Споры" value={disputes} dot="bg-rose-500" />
      <SummaryCell label="Завершены" value={closed} dot="bg-emerald-500" />
    </div>
  )
}

interface SummaryCellProps {
  label: string
  value: number
  dot: string
}

function SummaryCell({ label, value, dot }: SummaryCellProps) {
  return (
    <div className="rounded-2xl bg-muted/40 px-3 py-2.5">
      <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
        <span className={`w-1.5 h-1.5 rounded-full ${dot}`} />
        {label}
      </div>
      <p className="text-xl font-semibold tabular-nums mt-0.5">{value}</p>
    </div>
  )
}

function isVisible(job: SideJob, filter: FilterKey): boolean {
  if (filter === 'all') return true
  return job.status === filter
}

export default function EmployerSideJobs() {
  const [state, dispatch] = useReducer(reducer, {
    jobs: [], loading: true, checked: new Set<string>(), filter: 'all',
  })

  useEffect(() => {
    sideJobApi.list('employer')
      .then(jobs => dispatch({ type: 'loaded', jobs }))
      .catch(() => toast.error('Ошибка загрузки'))
  }, [])

  const visible = useMemo(
    () => state.jobs.filter(j => isVisible(j, state.filter)),
    [state.jobs, state.filter],
  )

  const handleDelete = useCallback(async (id: string) => {
    await sideJobApi.remove(id)
    dispatch({ type: 'remove', ids: [id] })
  }, [])

  const handlePublish = useCallback(async (id: string) => {
    const job = await sideJobApi.transition(id, 'PUBLISHED')
    dispatch({ type: 'update', job })
  }, [])

  const reload = useCallback(async () => {
    const jobs = await sideJobApi.list('employer')
    dispatch({ type: 'loaded', jobs })
  }, [])

  const handleBulk = useCallback(async (action: 'publish' | 'cancel' | 'delete') => {
    const ids = [...state.checked]
    if (!ids.length) return
    await sideJobApi.bulkAction(ids, action)
    if (action === 'delete') {
      dispatch({ type: 'remove', ids })
    } else {
      await reload()
    }
  }, [state.checked, reload])

  if (state.loading) {
    return (
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 space-y-3">
        <div className="h-8 w-48 rounded-lg bg-muted/40 animate-pulse" />
        <div className="h-20 rounded-2xl bg-muted/40 animate-pulse" />
        <div className="h-20 rounded-2xl bg-muted/40 animate-pulse" />
      </div>
    )
  }

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <header className="flex items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">Подработки</h1>
          <p className="text-sm text-muted-foreground">Задачи студентам и подбор исполнителей.</p>
        </div>
        <Link to="/employer/side-jobs/new" className="shrink-0">
          <Button size="sm" className="rounded-xl">
            <Plus className="w-4 h-4 mr-1" />Создать
          </Button>
        </Link>
      </header>

      <Summary jobs={state.jobs} />

      <div className="flex gap-1 overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
        {FILTERS.map(f => {
          const active = state.filter === f
          const count = f === 'all' ? state.jobs.length : state.jobs.filter(j => j.status === f).length
          return (
            <button
              key={f}
              type="button"
              onClick={() => dispatch({ type: 'filter', f })}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 h-8 rounded-lg text-sm font-medium transition-colors ${
                active
                  ? 'bg-foreground text-background'
                  : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
              }`}
            >
              {FILTER_LABELS[f]}
              {count > 0 && (
                <span className={`text-[11px] tabular-nums ${active ? 'text-background/70' : 'text-muted-foreground/70'}`}>
                  {count}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {visible.length > 1 && (
        <label className="flex items-center gap-2 text-xs text-muted-foreground px-3 cursor-pointer w-fit">
          <input
            type="checkbox"
            checked={state.checked.size === visible.length}
            onChange={e => dispatch({
              type: e.target.checked ? 'checkAll' : 'uncheckAll',
              ids: visible.map(j => j.id),
            } as Action)}
            className="h-3.5 w-3.5 cursor-pointer accent-foreground"
          />
          <span>Выбрать все ({visible.length})</span>
        </label>
      )}

      {!visible.length && (
        <div className="flex flex-col items-center justify-center text-center py-12 px-4">
          <span className="flex items-center justify-center w-12 h-12 rounded-2xl bg-muted/60 mb-3">
            <Inbox className="w-5 h-5 text-muted-foreground" />
          </span>
          <p className="text-sm font-medium">
            {state.filter === 'all' ? 'Ещё нет подработок' : `Нет задач со статусом «${STATUS_LABELS[state.filter]}»`}
          </p>
          <p className="text-xs text-muted-foreground mt-1 max-w-xs">
            Создайте первую — студенты получат уведомление и смогут откликнуться.
          </p>
        </div>
      )}

      <div>
        {visible.map(job => (
          <SideJobRow
            key={job.id}
            job={job}
            checked={state.checked.has(job.id)}
            onCheck={(id, v) => dispatch({ type: 'check', id, v })}
            onDelete={handleDelete}
            onPublish={handlePublish}
          />
        ))}
      </div>

      {state.checked.size > 0 && (
        <BulkBar
          count={state.checked.size}
          onPublish={() => handleBulk('publish')}
          onCancel={() => handleBulk('cancel')}
          onDelete={() => handleBulk('delete')}
          onClear={() => dispatch({ type: 'uncheckAll' })}
        />
      )}
    </div>
  )
}
