import { useEffect, useMemo, useReducer } from 'react'
import { AlertTriangle, Inbox, Search, Sparkles, TrendingUp, Wallet } from 'lucide-react'
import { Link } from 'react-router-dom'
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
const IN_REVIEW_STATUSES: SideJobStatus[] = ['SUBMITTED', 'REVIEW']
const EARNED_STATUSES: SideJobStatus[] = ['PAID', 'CLOSED']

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

const EMPTY_MESSAGES: Record<Tab, { title: string; hint: string; cta?: { label: string; to?: string; tab?: Tab } }> = {
  active: {
    title: 'Пока нет активных задач',
    hint: 'Загляните во вкладку «Конкурсы» — там открытые подработки, куда можно подать заявку.',
    cta: { label: 'Открытые конкурсы', tab: 'open' },
  },
  open: {
    title: 'Открытых конкурсов нет',
    hint: 'Они появятся здесь, как только работодатели опубликуют новые задачи.',
  },
  disputes: {
    title: 'Споров нет',
    hint: 'Это хорошие новости — все задачи проходят без конфликтов.',
  },
  archive: {
    title: 'Архив пуст',
    hint: 'Сюда попадают завершённые и отменённые задачи.',
  },
}

function numberToBudget(value: number): string {
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(value) + ' ₽'
}


interface StatProps {
  label: string
  value: string
  hint?: string
  icon: typeof Sparkles
  tone: 'amber' | 'violet' | 'emerald'
}

const TONE_BG: Record<StatProps['tone'], string> = {
  amber: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  violet: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
  emerald: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
}

function StatCard({ label, value, hint, icon: Icon, tone }: StatProps) {
  return (
    <div className="rounded-2xl border border-border/70 bg-card p-5 hover:border-border transition-colors">
      <div className="flex items-center justify-between">
        <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-medium">{label}</p>
        <span className={`flex items-center justify-center w-7 h-7 rounded-lg ${TONE_BG[tone]}`}>
          <Icon className="w-3.5 h-3.5" />
        </span>
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground tabular-nums">{value}</p>
      {hint && <p className="text-[12px] text-muted-foreground mt-0.5">{hint}</p>}
    </div>
  )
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

  const metrics = useMemo(() => {
    const mine = jobs.filter(j => j.assigned_student_id === userId || j.mode === 'named')
    const inReview = mine.filter(j => IN_REVIEW_STATUSES.includes(j.status)).length
    const earned = mine
      .filter(j => EARNED_STATUSES.includes(j.status))
      .reduce((sum, j) => {
        const total = j.total_budget ? Number(j.total_budget) : (j.compensation?.amount ?? 0)
        return Number.isNaN(total) ? sum : sum + total * 0.98
      }, 0)
    return { active: counters.active, inReview, earned }
  }, [jobs, userId, counters.active])

  const visible = useMemo(
    () => liveJobs.filter(j => passesTab(j, tab, userId) && passesQuery(j, query)),
    [liveJobs, tab, userId, query],
  )

  const blockedUntil = user?.side_jobs_blocked_until ?? null
  const isBlocked = !!blockedUntil && new Date(blockedUntil).getTime() > Date.now()
  const empty = EMPTY_MESSAGES[tab]
  const firstName = user?.name?.split(' ')[0] ?? 'Привет'

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 lg:py-10 space-y-6">
        <header className="flex flex-col md:flex-row md:items-end md:justify-between gap-3">
          <div className="space-y-1">
            <p className="text-[12px] text-muted-foreground font-medium">{firstName}, добро пожаловать.</p>
            <h1 className="text-[28px] sm:text-[32px] font-semibold tracking-tight text-foreground leading-tight">
              Подработки
            </h1>
          </div>
        </header>

        {isBlocked && (
          <div className="flex items-start gap-3 rounded-2xl bg-amber-50 dark:bg-amber-500/10 border border-amber-200/70 dark:border-amber-500/30 px-4 py-3 text-sm text-amber-900 dark:text-amber-200">
            <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
            <div className="space-y-0.5">
              <p className="font-medium">Приём новых подработок временно ограничен</p>
              <p className="text-xs text-amber-800/80 dark:text-amber-200/80">
                До {new Date(blockedUntil!).toLocaleDateString('ru')} · повторные нарушения дедлайнов.
              </p>
            </div>
          </div>
        )}

        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard
            label="Активные"
            value={String(metrics.active)}
            hint={metrics.active === 1 ? 'задача' : metrics.active >= 2 && metrics.active <= 4 ? 'задачи' : 'задач'}
            icon={Sparkles}
            tone="amber"
          />
          <StatCard
            label="На проверке"
            value={String(metrics.inReview)}
            hint="ждут решения работодателя"
            icon={TrendingUp}
            tone="violet"
          />
          <StatCard
            label="Заработано"
            value={metrics.earned > 0 ? numberToBudget(metrics.earned) : '—'}
            hint="после комиссии 2%"
            icon={Wallet}
            tone="emerald"
          />
        </div>

        <div className="sticky top-0 z-10 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 py-3 bg-background/80 backdrop-blur-md space-y-3">
          <div className="relative">
            <Search className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
            <input
              value={query}
              onChange={e => dispatch({ type: 'query', query: e.target.value })}
              placeholder="Поиск по названию или описанию"
              className="w-full h-11 pl-10 pr-3 rounded-xl bg-card border border-border/70 placeholder:text-muted-foreground text-[14px] text-foreground focus:outline-none focus:border-border transition-colors"
            />
          </div>

          <div className="flex gap-1 overflow-x-auto -mx-2 px-2">
            {TABS.map(t => {
              const active = tab === t.key
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => dispatch({ type: 'tab', tab: t.key })}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 h-9 rounded-lg text-[13px] font-medium transition-all ${
                    active
                      ? 'bg-foreground text-background shadow-sm'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
                >
                  {t.label}
                  {counters[t.key] > 0 && (
                    <span className={`text-[11px] tabular-nums font-normal ${active ? 'text-background/70' : 'text-muted-foreground/70'}`}>
                      {counters[t.key]}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>

        {state.loading && jobs.length === 0 && (
          <div className="grid gap-3 sm:grid-cols-2 animate-pulse">
            <div className="h-32 rounded-2xl bg-card border border-border/60" />
            <div className="h-32 rounded-2xl bg-card border border-border/60" />
            <div className="h-32 rounded-2xl bg-card border border-border/60" />
            <div className="h-32 rounded-2xl bg-card border border-border/60" />
          </div>
        )}

        {!state.loading && !visible.length && (
          <div className="flex flex-col items-center justify-center text-center py-16 px-4 rounded-2xl border border-border/70 bg-card">
            <span className="flex items-center justify-center w-12 h-12 rounded-2xl bg-muted mb-4">
              <Inbox className="w-5 h-5 text-muted-foreground" />
            </span>
            <p className="text-[15px] font-medium text-foreground">{empty.title}</p>
            <p className="text-[13px] text-muted-foreground mt-1 max-w-sm leading-relaxed">{empty.hint}</p>
            {empty.cta?.tab && (
              <button
                type="button"
                onClick={() => dispatch({ type: 'tab', tab: empty.cta!.tab! })}
                className="mt-4 inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-foreground text-background text-[13px] font-medium hover:bg-foreground/90 transition-colors"
              >
                {empty.cta.label}
              </button>
            )}
            {empty.cta?.to && (
              <Link
                to={empty.cta.to}
                className="mt-4 inline-flex items-center gap-1.5 h-9 px-4 rounded-lg bg-foreground text-background text-[13px] font-medium hover:bg-foreground/90 transition-colors"
              >
                {empty.cta.label}
              </Link>
            )}
          </div>
        )}

        {!!visible.length && (
          <div className="grid gap-3 sm:grid-cols-2">
            {visible.map(job => (
              <StudentJobCard
                key={job.id}
                job={job}
                onArchive={tab !== 'archive' ? handleArchive : undefined}
              />
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
