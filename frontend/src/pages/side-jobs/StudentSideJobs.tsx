import { useEffect, useMemo, useReducer } from 'react'
import { AlertTriangle, Inbox, Search } from 'lucide-react'
import { toast } from 'sonner'
import { sideJobApi, SideJob, SideJobStatus } from '@/src/lib/sideJobApi'
import { api } from '@/src/lib/api'
import { useAppStore } from '@/src/lib/store'
import { useWsNotifStore } from '@/src/lib/useWebSocket'
import StudentJobCard from '@/src/components/side-jobs/StudentJobCard'
import { archive, getArchivedSet } from '@/src/lib/sideJobArchive'

type Tab = 'active' | 'open' | 'archive' | 'disputes'

const TABS: { key: Tab; label: string }[] = [
  { key: 'active', label: 'Активные' },
  { key: 'open', label: 'Конкурсы' },
  { key: 'disputes', label: 'Споры' },
  { key: 'archive', label: 'Архив' },
]

const ACTIVE_STATUSES: SideJobStatus[] = [
  'PUBLISHED', 'MATCHING', 'IN_PROGRESS', 'SUBMITTED', 'REVIEW', 'REVISION', 'ACCEPTED',
]
const OPEN_STATUSES: SideJobStatus[] = ['PUBLISHED', 'MATCHING']
const ARCHIVE_STATUSES: SideJobStatus[] = ['PAID', 'CLOSED', 'CANCELLED', 'RESOLVED']
const DISPUTE_STATUSES: SideJobStatus[] = ['DISPUTED', 'ARBITRATION']

function passesTab(job: SideJob, tab: Tab, userId: string | undefined): boolean {
  switch (tab) {
    case 'active':
      return job.mode === 'named'
        ? !ARCHIVE_STATUSES.includes(job.status) && !DISPUTE_STATUSES.includes(job.status)
        : ACTIVE_STATUSES.includes(job.status) && job.assigned_student_id === userId
    case 'open':
      return OPEN_STATUSES.includes(job.status) && job.mode !== 'named'
    case 'archive':
      return ARCHIVE_STATUSES.includes(job.status)
    case 'disputes':
      return DISPUTE_STATUSES.includes(job.status)
  }
}

function passesQuery(job: SideJob, q: string): boolean {
  if (!q) return true
  const needle = q.toLowerCase()
  return job.title.toLowerCase().includes(needle) || job.description.toLowerCase().includes(needle)
}

interface State {
  jobs: SideJob[]
  loading: boolean
  tab: Tab
  query: string
  archived: Set<string>
}

type Action =
  | { type: 'jobs'; jobs: SideJob[] }
  | { type: 'tab'; tab: Tab }
  | { type: 'query'; query: string }
  | { type: 'archive'; id: string }

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'jobs': return { ...s, jobs: a.jobs, loading: false }
    case 'tab': return { ...s, tab: a.tab }
    case 'query': return { ...s, query: a.query }
    case 'archive': {
      const next = new Set(s.archived)
      next.add(a.id)
      return { ...s, archived: next }
    }
    default: return s
  }
}

const INITIAL: State = { jobs: [], loading: true, tab: 'active', query: '', archived: getArchivedSet() }

const EMPTY_MESSAGES: Record<Tab, { title: string; hint: string }> = {
  active: {
    title: 'Пока нет активных задач',
    hint: 'Загляните во вкладку «Конкурсы» — там открытые подработки, куда можно подать заявку.',
  },
  open: {
    title: 'Открытых конкурсов нет',
    hint: 'Они появятся здесь, как только работодатели опубликуют новые задачи.',
  },
  disputes: {
    title: 'Споров нет',
    hint: 'Это хорошие новости.',
  },
  archive: {
    title: 'Архив пуст',
    hint: 'Сюда попадают завершённые и отменённые задачи.',
  },
}

export default function StudentSideJobs() {
  const [state, dispatch] = useReducer(reducer, INITIAL)
  const { jobs, tab, query, archived } = state
  const user = useAppStore(s => s.user)
  const userId = user?.id

  useEffect(() => {
    sideJobApi.list('student', { includeArchived: true }).then(rows => dispatch({ type: 'jobs', jobs: rows }))
    api.markSideJobsRead().catch(() => {})
    useWsNotifStore.getState().resetSideJobs()
  }, [])

  const handleArchive = (id: string) => {
    dispatch({ type: 'archive', id })
    archive(id).catch(err => toast.error(err instanceof Error ? err.message : 'Не удалось архивировать'))
  }

  const liveJobs = useMemo(
    () => {
      if (tab === 'archive') return jobs.filter(j => archived.has(j.id) || j.student_archived_at)
      return jobs.filter(j => !archived.has(j.id) && !j.student_archived_at)
    },
    [jobs, archived, tab],
  )

  const counters = useMemo(() => ({
    active: jobs.filter(j => !archived.has(j.id) && passesTab(j, 'active', userId)).length,
    open: jobs.filter(j => !archived.has(j.id) && passesTab(j, 'open', userId)).length,
    archive: jobs.filter(j => passesTab(j, 'archive', userId)).length,
    disputes: jobs.filter(j => !archived.has(j.id) && passesTab(j, 'disputes', userId)).length,
  }), [jobs, userId, archived])

  const visible = useMemo(
    () => liveJobs.filter(j => passesTab(j, tab, userId) && passesQuery(j, query)),
    [liveJobs, tab, userId, query],
  )

  const blockedUntil = user?.side_jobs_blocked_until ?? null
  const isBlocked = !!blockedUntil && new Date(blockedUntil).getTime() > Date.now()
  const empty = EMPTY_MESSAGES[tab]

  return (
    <div className="max-w-3xl mx-auto px-4 sm:px-6 py-6 space-y-6">
      <header className="space-y-1">
        <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">Подработки</h1>
        <p className="text-sm text-muted-foreground">
          Назначенные вам задачи, открытые конкурсы и архив.
        </p>
      </header>

      {isBlocked && (
        <div className="flex items-start gap-2.5 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900">
          <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
          <div className="space-y-0.5">
            <p className="font-medium">Приём новых подработок ограничен</p>
            <p className="text-xs text-amber-800/80">
              До {new Date(blockedUntil!).toLocaleDateString('ru')}. Повторные нарушения дедлайнов.
            </p>
          </div>
        </div>
      )}

      <div className="relative">
        <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <input
          value={query}
          onChange={e => dispatch({ type: 'query', query: e.target.value })}
          placeholder="Поиск по названию или описанию"
          className="w-full h-10 pl-10 pr-3 rounded-xl bg-muted/50 placeholder:text-muted-foreground/70 text-sm focus:outline-none focus:bg-muted/70 transition-colors"
        />
      </div>

      <div className="flex gap-1 overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0">
        {TABS.map(t => {
          const active = tab === t.key
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => dispatch({ type: 'tab', tab: t.key })}
              className={`shrink-0 inline-flex items-center gap-1.5 px-3 h-8 rounded-lg text-sm font-medium transition-colors ${
                active
                  ? 'bg-foreground text-background'
                  : 'text-muted-foreground hover:bg-muted/60 hover:text-foreground'
              }`}
            >
              {t.label}
              {counters[t.key] > 0 && (
                <span className={`text-[11px] tabular-nums ${active ? 'text-background/70' : 'text-muted-foreground/70'}`}>
                  {counters[t.key]}
                </span>
              )}
            </button>
          )
        })}
      </div>

      {state.loading && jobs.length === 0 && (
        <div className="space-y-2 animate-pulse">
          <div className="h-20 rounded-2xl bg-muted/40" />
          <div className="h-20 rounded-2xl bg-muted/40" />
        </div>
      )}

      {!state.loading && !visible.length && (
        <div className="flex flex-col items-center justify-center text-center py-12 px-4">
          <span className="flex items-center justify-center w-12 h-12 rounded-2xl bg-muted/60 mb-3">
            <Inbox className="w-5 h-5 text-muted-foreground" />
          </span>
          <p className="text-sm font-medium">{empty.title}</p>
          <p className="text-xs text-muted-foreground mt-1 max-w-xs">{empty.hint}</p>
        </div>
      )}

      <div className="space-y-1">
        {visible.map(job => (
          <StudentJobCard
            key={job.id}
            job={job}
            onArchive={tab !== 'archive' ? handleArchive : undefined}
          />
        ))}
      </div>
    </div>
  )
}
