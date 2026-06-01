import { useCallback, useEffect, useMemo, useReducer } from 'react'
import { Link } from 'react-router-dom'
import { Briefcase, CheckCircle2, Inbox, Plus, Sparkles, AlertCircle } from 'lucide-react'
import { toast } from 'sonner'
import { sideJobApi, SideJob } from '@/src/lib/sideJobApi'
import SideJobRow, { STATUS_LABELS } from '@/src/components/side-jobs/SideJobRow'
import SideJobNotifBell from '@/src/components/side-jobs/SideJobNotifBell'
import { useSideJobNotifications } from '@/src/hooks/useSideJobNotifications'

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

const IN_WORK_STATUSES = ['MATCHING', 'IN_PROGRESS', 'REVIEW', 'REVISION', 'SUBMITTED'] as const
const DONE_STATUSES = ['PAID', 'CLOSED', 'RESOLVED'] as const
const DISPUTE_STATUSES = ['DISPUTED', 'ARBITRATION'] as const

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


interface StatProps {
  label: string
  value: string
  hint?: string
  icon: typeof Sparkles
  tone: 'amber' | 'violet' | 'emerald' | 'rose'
}

const TONE_BG: Record<StatProps['tone'], string> = {
  amber: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  violet: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
  emerald: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
  rose: 'bg-rose-100 text-rose-700 dark:bg-rose-500/15 dark:text-rose-300',
}

function StatCard({ label, value, hint, icon: Icon, tone }: StatProps) {
  return (
    <div className="rounded-2xl border border-border/70 bg-card p-5 hover:border-border transition-colors">
      <div className="flex items-center justify-between">
        <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-medium">{label}</p>
        <span className={`flex items-center justify-center size-7 rounded-lg ${TONE_BG[tone]}`}>
          <Icon className="size-3.5" />
        </span>
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground tabular-nums">{value}</p>
      {hint && <p className="text-[12px] text-muted-foreground mt-0.5">{hint}</p>}
    </div>
  )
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
        className="text-xs font-medium px-3 h-8 rounded-xl text-rose-300 dark:text-amber-300 hover:bg-rose-400/15 dark:hover:bg-amber-400/15"
      >
        Удалить
      </button>
      <button
        type="button"
        onClick={props.onClear}
        className="text-xs font-medium size-8 rounded-xl hover:bg-background/10"
        aria-label="Очистить"
      >
        ✕
      </button>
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
  const { forJob } = useSideJobNotifications()

  useEffect(() => {
    sideJobApi.list('employer')
      .then(jobs => dispatch({ type: 'loaded', jobs }))
      .catch(() => toast.error('Ошибка загрузки'))
  }, [])

  const visible = useMemo(
    () => state.jobs.filter(j => isVisible(j, state.filter)),
    [state.jobs, state.filter],
  )

  const metrics = useMemo(() => ({
    total: state.jobs.length,
    inWork: state.jobs.filter(j => (IN_WORK_STATUSES as readonly string[]).includes(j.status)).length,
    done: state.jobs.filter(j => (DONE_STATUSES as readonly string[]).includes(j.status)).length,
    disputes: state.jobs.filter(j => (DISPUTE_STATUSES as readonly string[]).includes(j.status)).length,
  }), [state.jobs])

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

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:p-8 lg:py-10 space-y-6">
        <div className="flex justify-end items-center gap-2">
          <SideJobNotifBell basePath="/employer/side-jobs" />
          <Link
            to="/employer/side-jobs/new"
            className="inline-flex items-center gap-1.5 h-10 px-4 rounded-xl bg-foreground text-background text-[13px] font-medium hover:bg-foreground/90 transition-colors"
          >
            <Plus className="size-4" />Создать
          </Link>
        </div>

        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard
            label="Всего"
            value={String(metrics.total)}
            hint={metrics.total === 1 ? 'задача' : 'задач'}
            icon={Briefcase}
            tone="amber"
          />
          <StatCard
            label="В работе"
            value={String(metrics.inWork)}
            hint="идут к завершению"
            icon={Sparkles}
            tone="violet"
          />
          <StatCard
            label={metrics.disputes > 0 ? 'Споры' : 'Завершены'}
            value={String(metrics.disputes > 0 ? metrics.disputes : metrics.done)}
            hint={metrics.disputes > 0 ? 'требуют внимания' : 'успешно закрыто'}
            icon={metrics.disputes > 0 ? AlertCircle : CheckCircle2}
            tone={metrics.disputes > 0 ? 'rose' : 'emerald'}
          />
        </div>

        <div className="sticky top-0 z-10 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 py-3 bg-background/80 backdrop-blur-md">
          <div className="flex gap-1 overflow-x-auto -mx-2 px-2">
            {FILTERS.map(f => {
              const active = state.filter === f
              const count = f === 'all' ? state.jobs.length : state.jobs.filter(j => j.status === f).length
              return (
                <button
                  key={f}
                  type="button"
                  onClick={() => dispatch({ type: 'filter', f })}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 h-9 rounded-lg text-[13px] font-medium transition-all ${
                    active
                      ? 'bg-foreground text-background shadow-sm'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
                >
                  {FILTER_LABELS[f]}
                  {count > 0 && (
                    <span className={`text-[11px] tabular-nums font-normal ${active ? 'text-background/70' : 'text-muted-foreground/70'}`}>
                      {count}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>

        {state.loading && (
          <div className="space-y-3 animate-pulse">
            <div className="h-20 rounded-2xl bg-card border border-border/60" />
            <div className="h-20 rounded-2xl bg-card border border-border/60" />
          </div>
        )}

        {!state.loading && visible.length > 1 && (
          <label className="flex items-center gap-2 text-xs text-muted-foreground px-3 cursor-pointer w-fit">
            <input
              type="checkbox"
              checked={state.checked.size === visible.length}
              onChange={e => dispatch({
                type: e.target.checked ? 'checkAll' : 'uncheckAll',
                ids: visible.map(j => j.id),
              } as Action)}
              className="size-3.5 cursor-pointer accent-foreground"
            />
            <span>Выбрать все ({visible.length})</span>
          </label>
        )}

        {!state.loading && !visible.length && (
          <div className="flex flex-col items-center justify-center text-center py-16 px-4 rounded-2xl border border-border/70 bg-card">
            <span className="flex items-center justify-center size-12 rounded-2xl bg-muted mb-4">
              <Inbox className="size-5 text-muted-foreground" />
            </span>
            <p className="text-[15px] font-medium text-foreground">
              {state.filter === 'all' ? 'Ещё нет подработок' : `Нет задач со статусом «${STATUS_LABELS[state.filter]}»`}
            </p>
            <p className="text-[13px] text-muted-foreground mt-1 max-w-sm">
              Создайте первую, студенты получат уведомление и смогут откликнуться.
            </p>
            <Link
              to="/employer/side-jobs/new"
              className="mt-4 inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-foreground text-background text-[13px] font-medium hover:bg-foreground/90 transition-colors"
            >
              <Plus className="size-4" />Создать подработку
            </Link>
          </div>
        )}

        {!state.loading && visible.length > 0 && (
          <div className="space-y-2">
            {visible.map(job => (
              <SideJobRow
                key={job.id}
                job={job}
                checked={state.checked.has(job.id)}
                onCheck={(id, v) => dispatch({ type: 'check', id, v })}
                onDelete={handleDelete}
                onPublish={handlePublish}
                unread={forJob(job.id).total}
              />
            ))}
          </div>
        )}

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
    </div>
  )
}
