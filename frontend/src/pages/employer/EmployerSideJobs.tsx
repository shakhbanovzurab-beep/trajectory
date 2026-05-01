import { useEffect, useReducer, useCallback } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/src/components/ui/button'
import { Plus } from 'lucide-react'
import { sideJobApi, SideJob } from '@/src/lib/sideJobApi'
import SideJobRow, { STATUS_LABELS } from '@/src/components/side-jobs/SideJobRow'

const FILTERS = ['all', 'DRAFT', 'PUBLISHED', 'IN_PROGRESS', 'CLOSED', 'CANCELLED']
const FILTER_LABELS: Record<string, string> = {
  all: 'Все', DRAFT: 'Черновики', PUBLISHED: 'Опубликованы',
  IN_PROGRESS: 'В работе', CLOSED: 'Завершены', CANCELLED: 'Отменены',
}

type State = { jobs: SideJob[]; loading: boolean; checked: Set<string>; filter: string }
type Action =
  | { type: 'loaded'; jobs: SideJob[] }
  | { type: 'check'; id: string; v: boolean }
  | { type: 'checkAll' }
  | { type: 'uncheckAll' }
  | { type: 'filter'; f: string }
  | { type: 'remove'; ids: string[] }
  | { type: 'update'; job: SideJob }

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'loaded': return { ...s, jobs: a.jobs, loading: false }
    case 'check': {
      const c = new Set(s.checked)
      a.v ? c.add(a.id) : c.delete(a.id)
      return { ...s, checked: c }
    }
    case 'checkAll': {
      const visible = s.jobs.filter(j => s.filter === 'all' || j.status === s.filter)
      return { ...s, checked: new Set(visible.map(j => j.id)) }
    }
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
  onDelete: () => void
  onCancel: () => void
  onClear: () => void
}

function BulkBar({ count, onPublish, onDelete, onCancel, onClear }: BulkBarProps) {
  return (
    <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 flex items-center gap-2 bg-background border rounded-full px-4 py-2 shadow-lg">
      <span className="text-sm font-medium mr-2">Выбрано: {count}</span>
      <Button size="sm" variant="outline" onClick={onPublish}>Опубликовать</Button>
      <Button size="sm" variant="outline" onClick={onCancel}>Отменить</Button>
      <Button size="sm" variant="destructive" onClick={onDelete}>Удалить</Button>
      <Button size="sm" variant="ghost" onClick={onClear}>✕</Button>
    </div>
  )
}

export default function EmployerSideJobs() {
  const [state, dispatch] = useReducer(reducer, {
    jobs: [], loading: true, checked: new Set<string>(), filter: 'all',
  })

  useEffect(() => {
    sideJobApi.list('employer').then(jobs => dispatch({ type: 'loaded', jobs }))
  }, [])

  const handleDelete = useCallback(async (id: string) => {
    await sideJobApi.remove(id)
    dispatch({ type: 'remove', ids: [id] })
  }, [])

  const handlePublish = useCallback(async (id: string) => {
    const job = await sideJobApi.transition(id, 'PUBLISHED')
    dispatch({ type: 'update', job })
  }, [])

  const handleBulkDelete = useCallback(async () => {
    const ids = [...state.checked]
    await sideJobApi.bulkAction(ids, 'delete')
    dispatch({ type: 'remove', ids })
  }, [state.checked])

  const handleBulkPublish = useCallback(async () => {
    const ids = [...state.checked]
    await sideJobApi.bulkAction(ids, 'publish')
    const updated = await sideJobApi.list('employer')
    dispatch({ type: 'loaded', jobs: updated })
  }, [state.checked])

  const handleBulkCancel = useCallback(async () => {
    const ids = [...state.checked]
    await sideJobApi.bulkAction(ids, 'cancel')
    const updated = await sideJobApi.list('employer')
    dispatch({ type: 'loaded', jobs: updated })
  }, [state.checked])

  const visible = state.jobs.filter(j => state.filter === 'all' || j.status === state.filter)

  if (state.loading) return <p className="p-6 text-sm text-muted-foreground">Загрузка…</p>

  return (
    <div className="max-w-2xl mx-auto p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Мои подработки</h1>
        <Link to="/employer/side-jobs/new">
          <Button size="sm"><Plus className="w-4 h-4 mr-1" />Создать</Button>
        </Link>
      </div>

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
            onChange={e => dispatch({ type: e.target.checked ? 'checkAll' : 'uncheckAll' })}
            className="h-4 w-4 cursor-pointer"
          />
          <span>Выбрать все ({visible.length})</span>
        </div>
      )}

      {!visible.length && (
        <p className="text-sm text-muted-foreground">
          {state.filter === 'all' ? 'Подработок пока нет.' : `Нет подработок со статусом «${STATUS_LABELS[state.filter]}».`}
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
          onPublish={handleBulkPublish}
          onDelete={handleBulkDelete}
          onCancel={handleBulkCancel}
          onClear={() => dispatch({ type: 'uncheckAll' })}
        />
      )}
    </div>
  )
}
