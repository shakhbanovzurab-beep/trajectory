import { useEffect, useReducer, useEffectEvent } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { Input } from '@/src/components/ui/input'
import { Button } from '@/src/components/ui/button'
import { adminSideJobApi, AuditEntry } from '@/src/lib/adminSideJobApi'
import { toast } from 'sonner'

interface Filters { job_id: string; actor_id: string; action: string }

interface State { filters: Filters; entries: AuditEntry[]; loading: boolean }

type Action =
  | { type: 'set'; field: keyof Filters; value: string }
  | { type: 'loaded'; entries: AuditEntry[] }
  | { type: 'loading' }

const INITIAL: State = {
  filters: { job_id: '', actor_id: '', action: '' },
  entries: [],
  loading: true,
}

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'set': return { ...s, filters: { ...s.filters, [a.field]: a.value } }
    case 'loading': return { ...s, loading: true }
    case 'loaded': return { ...s, entries: a.entries, loading: false }
    default: return s
  }
}


function Row({ e }: { e: AuditEntry }) {
  return (
    <div className="rounded border bg-card px-3 py-2 text-xs space-y-1">
      <div className="flex items-center justify-between gap-2">
        <span className="font-medium">{e.action}</span>
        <span className="text-muted-foreground">{new Date(e.created_at).toLocaleString('ru')}</span>
      </div>
      <p className="text-muted-foreground">
        {e.actor_role ?? '?'} {e.actor_id?.slice(0, 8) ?? '—'} · job {e.side_job_id?.slice(0, 8) ?? '—'}
      </p>
      {e.before && <pre className="text-[11px] text-muted-foreground">before: {JSON.stringify(e.before)}</pre>}
      {e.after && <pre className="text-[11px]">after: {JSON.stringify(e.after)}</pre>}
    </div>
  )
}


export default function AdminAuditLog() {
  const [state, dispatch] = useReducer(reducer, INITIAL)

  const load = async () => {
    dispatch({ type: 'loading' })
    try {
      const entries = await adminSideJobApi.audit({
        job_id: state.filters.job_id || undefined,
        actor_id: state.filters.actor_id || undefined,
        action: state.filters.action || undefined,
        limit: 200,
      })
      dispatch({ type: 'loaded', entries })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка')
      dispatch({ type: 'loaded', entries: [] })
    }
  }

  const loadOnMount = useEffectEvent(() => { load() })
  useEffect(() => { loadOnMount() }, [])

  return (
    <div className="max-w-4xl mx-auto p-6 space-y-4">
      <Link to="/admin/side-jobs" className="text-xs text-muted-foreground hover:underline inline-flex items-center gap-1">
        <ArrowLeft className="size-3" />К админке
      </Link>
      <h1 className="text-xl font-bold">Audit log</h1>
      <div className="grid grid-cols-3 gap-2">
        <Input
          value={state.filters.job_id}
          onChange={e => dispatch({ type: 'set', field: 'job_id', value: e.target.value })}
          placeholder="job_id"
        />
        <Input
          value={state.filters.actor_id}
          onChange={e => dispatch({ type: 'set', field: 'actor_id', value: e.target.value })}
          placeholder="actor_id"
        />
        <Input
          value={state.filters.action}
          onChange={e => dispatch({ type: 'set', field: 'action', value: e.target.value })}
          placeholder="action (например dispute.resolve)"
        />
      </div>
      <Button size="sm" onClick={load}>Применить фильтры</Button>
      {state.loading
        ? <p className="text-sm text-muted-foreground">Загрузка…</p>
        : state.entries.length === 0
          ? <p className="text-sm text-muted-foreground">Записей не найдено.</p>
          : <div className="space-y-1">{state.entries.map(e => <Row key={e.id} e={e} />)}</div>}
    </div>
  )
}
