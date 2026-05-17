import { useEffect, useMemo, useReducer } from 'react'
import { Search } from 'lucide-react'
import { Input } from '@/src/components/ui/input'
import { sideJobApi, SideJob, SideJobStatus } from '@/src/lib/sideJobApi'
import { api } from '@/src/lib/api'
import { useAppStore } from '@/src/lib/store'
import { useWsNotifStore } from '@/src/lib/useWebSocket'
import StudentJobCard from '@/src/components/side-jobs/StudentJobCard'
import { archive, getArchivedSet } from '@/src/lib/sideJobArchive'

type Tab = 'active' | 'open' | 'archive' | 'disputes'

const TABS: { key: Tab; label: string }[] = [
  { key: 'active', label: 'Активные' },
  { key: 'open', label: 'Открытые конкурсы' },
  { key: 'archive', label: 'Архив' },
  { key: 'disputes', label: 'Споры' },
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
      // Named jobs reach a student only via invitation/assignment — always personal,
      // so show them at any lifecycle stage except archived/disputed (incl. DRAFT
      // jobs awaiting the student's НЭП signature).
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

export default function StudentSideJobs() {
  const [state, dispatch] = useReducer(reducer, INITIAL)
  const { jobs, tab, query, archived } = state
  const userId = useAppStore(s => s.user?.id)

  useEffect(() => {
    sideJobApi.list('student').then(rows => dispatch({ type: 'jobs', jobs: rows }))
    api.markSideJobsRead().catch(() => {})
    useWsNotifStore.getState().resetSideJobs()
  }, [])

  const handleArchive = (id: string) => {
    archive(id)
    dispatch({ type: 'archive', id })
  }

  const liveJobs = useMemo(
    () => (tab === 'archive' ? jobs : jobs.filter(j => !archived.has(j.id))),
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

  return (
    <div className="max-w-3xl mx-auto p-6 space-y-5">
      <div className="space-y-1">
        <h1 className="text-xl font-bold">Подработки</h1>
        <p className="text-sm text-muted-foreground">Назначенные вам, открытые конкурсы и архив.</p>
      </div>

      <div className="flex flex-wrap gap-1">
        {TABS.map(t => (
          <button
            key={t.key}
            type="button"
            onClick={() => dispatch({ type: 'tab', tab: t.key })}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
              tab === t.key
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted text-muted-foreground hover:bg-muted/80'
            }`}
          >
            {t.label}
            <span className="ml-1 opacity-70">({counters[t.key]})</span>
          </button>
        ))}
      </div>

      <div className="relative">
        <Search className="w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" />
        <Input
          value={query}
          onChange={e => dispatch({ type: 'query', query: e.target.value })}
          placeholder="Поиск по названию или описанию"
          className="pl-9"
        />
      </div>

      {state.loading && jobs.length === 0 && (
        <div className="space-y-2 animate-pulse">
          <div className="h-24 rounded-lg border bg-muted/30" />
          <div className="h-24 rounded-lg border bg-muted/30" />
        </div>
      )}

      {!state.loading && !visible.length && (
        <p className="text-sm text-muted-foreground rounded-lg border border-dashed p-8 text-center">
          Ничего не найдено в этой вкладке.
        </p>
      )}

      <div className="space-y-3">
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
