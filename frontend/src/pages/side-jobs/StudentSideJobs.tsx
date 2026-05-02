import { useEffect, useMemo, useState } from 'react'
import { Search } from 'lucide-react'
import { Input } from '@/src/components/ui/input'
import { sideJobApi, SideJob, SideJobStatus } from '@/src/lib/sideJobApi'
import { useAppStore } from '@/src/lib/store'
import StudentJobCard from '@/src/components/side-jobs/StudentJobCard'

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
      return ACTIVE_STATUSES.includes(job.status) && job.assigned_student_id === userId
    case 'open':
      return OPEN_STATUSES.includes(job.status) && (job.mode !== 'named' || job.assigned_student_id !== userId)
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


export default function StudentSideJobs() {
  const [jobs, setJobs] = useState<SideJob[]>([])
  const [loading, setLoading] = useState(true)
  const [tab, setTab] = useState<Tab>('active')
  const [query, setQuery] = useState('')
  const userId = useAppStore(s => s.user?.id)

  useEffect(() => {
    sideJobApi.list('student').then(setJobs).finally(() => setLoading(false))
  }, [])

  const counters = useMemo(() => ({
    active: jobs.filter(j => passesTab(j, 'active', userId)).length,
    open: jobs.filter(j => passesTab(j, 'open', userId)).length,
    archive: jobs.filter(j => passesTab(j, 'archive', userId)).length,
    disputes: jobs.filter(j => passesTab(j, 'disputes', userId)).length,
  }), [jobs, userId])

  const visible = useMemo(
    () => jobs.filter(j => passesTab(j, tab, userId) && passesQuery(j, query)),
    [jobs, tab, userId, query],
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
            onClick={() => setTab(t.key)}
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
          onChange={e => setQuery(e.target.value)}
          placeholder="Поиск по названию или описанию"
          className="pl-9"
        />
      </div>

      {loading && <p className="text-sm text-muted-foreground">Загрузка…</p>}

      {!loading && !visible.length && (
        <p className="text-sm text-muted-foreground rounded-lg border border-dashed p-8 text-center">
          Ничего не найдено в этой вкладке.
        </p>
      )}

      <div className="space-y-3">
        {visible.map(job => <StudentJobCard key={job.id} job={job} />)}
      </div>
    </div>
  )
}
