import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { ShieldAlert, Wallet, AlertTriangle, Clock, ArrowRight } from 'lucide-react'
import { SideJob } from '@/src/lib/sideJobApi'
import { adminSideJobApi, AdminDashboard } from '@/src/lib/adminSideJobApi'
import StatusPill from '@/src/components/side-jobs/StatusPill'
import { toast } from 'sonner'

const FILTERS = ['DISPUTED', 'ARBITRATION', 'REVIEW', 'IN_PROGRESS', 'all'] as const
type Filter = (typeof FILTERS)[number]

const FILTER_LABEL: Record<Filter, string> = {
  DISPUTED: 'В споре',
  ARBITRATION: 'На арбитраже',
  REVIEW: 'На проверке',
  IN_PROGRESS: 'В работе',
  all: 'Все',
}


function MetricCard({ icon: Icon, label, value, tone }: {
  icon: typeof ShieldAlert; label: string; value: string | number; tone: string
}) {
  return (
    <div className="rounded-lg border bg-card p-3">
      <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted-foreground">
        <Icon className="size-3.5" />{label}
      </div>
      <p className={`text-2xl font-semibold mt-1 ${tone}`}>{value}</p>
    </div>
  )
}


function DashboardBar({ data }: { data: AdminDashboard | null }) {
  if (!data) return <p className="text-sm text-muted-foreground">Загрузка метрик…</p>
  const avg = data.avg_resolution_minutes_30d
  return (
    <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
      <MetricCard icon={ShieldAlert} label="Открытых споров" value={data.open_disputes} tone="text-red-700" />
      <MetricCard icon={ShieldAlert} label="На арбитраже" value={data.in_arbitration} tone="text-red-800" />
      <MetricCard
        icon={Clock} label="Среднее (30д), мин"
        value={avg != null ? avg.toFixed(0) : '—'} tone="text-foreground"
      />
      <MetricCard
        icon={Wallet} label="Возвраты (30д), ₽"
        value={Math.round(data.refund_volume_30d).toLocaleString('ru')} tone="text-foreground"
      />
      <MetricCard
        icon={AlertTriangle} label="Risk-flagged" value={data.risky_jobs} tone="text-amber-700"
      />
    </div>
  )
}


function JobRow({ job }: { job: SideJob }) {
  return (
    <Link
      to={`/admin/side-jobs/${job.id}`}
      className="flex items-center gap-3 rounded-lg border bg-card p-3 hover:border-primary/40 transition-colors"
    >
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-2 mb-1">
          <p className="text-sm font-medium truncate">{job.title}</p>
          <StatusPill status={job.status} />
          {job.risk_score >= 50 && (
            <span className="text-[11px] inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 text-amber-700 px-1.5">
              <AlertTriangle className="size-3" />risk {job.risk_score}
            </span>
          )}
        </div>
        <p className="text-xs text-muted-foreground">
          Работодатель {job.employer_id.slice(0, 8)}… · {new Date(job.updated_at).toLocaleString('ru')}
        </p>
      </div>
      <ArrowRight className="size-4 text-muted-foreground" />
    </Link>
  )
}


export default function AdminSideJobs() {
  const [dashboard, setDashboard] = useState<AdminDashboard | null>(null)
  const [jobs, setJobs] = useState<SideJob[]>([])
  const [filter, setFilter] = useState<Filter>('DISPUTED')
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    adminSideJobApi.dashboard().then(setDashboard).catch(() => null)
  }, [])

  useEffect(() => {
    // react-doctor-disable-next-line react-doctor/no-chain-state-updates -- intentional effect (data load / livekit / auth / media / mount-only)
    setLoading(true)
    adminSideJobApi.listJobs(filter === 'all' ? {} : { status: filter })
      .then(setJobs)
      .catch(e => toast.error(e instanceof Error ? e.message : 'Ошибка'))
      .finally(() => setLoading(false))
  }, [filter])

  return (
    <div className="max-w-5xl mx-auto p-6 space-y-5">
      <div>
        <h1 className="text-xl font-bold">Подработки · Админка</h1>
        <p className="text-sm text-muted-foreground">Очередь споров, force-state, audit log.</p>
      </div>

      <DashboardBar data={dashboard} />

      <div className="flex flex-wrap items-center gap-2">
        {FILTERS.map(f => (
          <button
            key={f}
            type="button"
            onClick={() => setFilter(f)}
            className={`px-3 py-1.5 rounded-full text-xs font-medium transition-colors ${
              filter === f
                ? 'bg-primary text-primary-foreground'
                : 'bg-muted text-muted-foreground hover:bg-muted/80'
            }`}
          >
            {FILTER_LABEL[f]}
          </button>
        ))}
        <Link
          to="/admin/side-jobs/audit"
          className="ml-auto text-xs text-primary hover:underline"
        >
          Открыть audit log →
        </Link>
      </div>

      {loading
        ? <p className="text-sm text-muted-foreground">Загрузка…</p>
        : jobs.length === 0
          ? <p className="text-sm text-muted-foreground rounded-lg border border-dashed p-8 text-center">
              Задач с этим статусом нет.
            </p>
          : <div className="space-y-2">{jobs.map(j => <JobRow key={j.id} job={j} />)}</div>}
    </div>
  )
}
