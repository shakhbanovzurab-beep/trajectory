import { useCallback, useEffect, useMemo, useReducer } from 'react'
import { Link } from 'react-router-dom'
import { Plus } from 'lucide-react'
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
  REVIEW: 'На проверке',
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
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 bg-background border rounded-full px-4 py-2 shadow-lg">
      <span className="text-sm font-medium mr-2">Выбрано: {props.count}</span>
      <Button size="sm" variant="outline" onClick={props.onPublish}>Опубликовать</Button>
      <Button size="sm" variant="outline" onClick={props.onCancel}>Отменить</Button>
      <Button size="sm" variant="destructive" onClick={props.onDelete}>Удалить</Button>
      <Button size="sm" variant="ghost" onClick={props.onClear}>✕</Button>
    </div>
  )
}

interface MetricsBarProps {
  jobs: SideJob[]
}

function MetricsBar({ jobs }: MetricsBarProps) {
  const inWork = jobs.filter(j => ['MATCHING', 'IN_PROGRESS', 'REVIEW', 'REVISION', 'SUBMITTED'].includes(j.status)).length
  const disputes = jobs.filter(j => ['DISPUTED', 'ARBITRATION'].includes(j.status)).length
  const closed = jobs.filter(j => ['PAID', 'CLOSED', 'RESOLVED'].includes(j.status)).length
  return (
    <div className="grid grid-cols-3 gap-3 text-sm">
      <Metric label="В работе" value={inWork} tone="text-amber-700" />
      <Metric label="Споры" value={disputes} tone="text-red-700" />
      <Metric label="Завершены" value={closed} tone="text-emerald-700" />
    </div>
  )
}

function Metric({ label, value, tone }: { label: string; value: number; tone: string }) {
  return (
    <div className="rounded-lg border bg-card px-3 py-2">
      <p className="text-xs text-muted-foreground">{label}</p>
      <p className={`text-lg font-semibold ${tone}`}>{value}</p>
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

  if (state.loading) return <p className="p-6 text-sm text-muted-foreground">Загрузка…</p>

  return (
    <div className="max-w-3xl mx-auto p-6 space-y-5">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-xl font-bold">Подработки</h1>
          <p className="text-sm text-muted-foreground">Управление задачами и подбор студентов.</p>
        </div>
        <Link to="/employer/side-jobs/new">
          <Button size="sm"><Plus className="w-4 h-4 mr-1" />Создать</Button>
        </Link>
      </div>

      <MetricsBar jobs={state.jobs} />

      <div className="flex flex-wrap gap-1">
        {FILTERS.map(f => (
          <button
            key={f}
            onClick={() => dispatch({ type: 'filter', f })}
            className={`px-3 py-1 rounded-full text-xs font-medium transition-colors ${
              state.filter === f
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted text-muted-foreground hover:bg-muted/80'
            }`}
          >
            {FILTER_LABELS[f]}
            {f !== 'all' && (
              <span className="ml-1 opacity-70">
                ({state.jobs.filter(j => j.status === f).length})
              </span>
            )}
          </button>
        ))}
      </div>

      {visible.length > 1 && (
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <input
            type="checkbox"
            checked={state.checked.size === visible.length}
            onChange={e => dispatch({
              type: e.target.checked ? 'checkAll' : 'uncheckAll',
              ids: visible.map(j => j.id),
            } as Action)}
            className="h-4 w-4 cursor-pointer"
          />
          <span>Выбрать все ({visible.length})</span>
        </div>
      )}

      {!visible.length && (
        <p className="text-sm text-muted-foreground rounded-lg border border-dashed p-8 text-center">
          {state.filter === 'all'
            ? 'Ещё не создано ни одной подработки.'
            : `Нет подработок со статусом «${STATUS_LABELS[state.filter]}».`}
        </p>
      )}

      <div className="space-y-3">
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
