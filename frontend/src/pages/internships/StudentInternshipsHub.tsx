import { useEffect, useMemo, useReducer } from 'react'
import { Building2, FileText, HandCoins, Search, Sparkles, TrendingUp } from 'lucide-react'
import { toast } from 'sonner'
import {
  CompanyCard,
  internshipsApi,
  InternshipAgreement,
  InternshipApplication,
  InternshipPeriod,
} from '@/src/lib/internshipsApi'
import PeriodBanner from '@/src/components/internships/PeriodBanner'
import CompanyCardItem from '@/src/components/internships/CompanyCard'
import CardsSkeleton from '@/src/components/internships/CardsSkeleton'
import ApplicationsList from '@/src/components/internships/ApplicationsList'
import { useTr } from '@/src/lib/internshipsT'
import StudentAgreementsList from './_StudentAgreementsList'

type SortKey = 'match' | 'rating' | 'name'
type Tab = 'companies' | 'applications' | 'agreements'

interface State {
  period: InternshipPeriod | null
  companies: CompanyCard[]
  applications: InternshipApplication[]
  agreements: InternshipAgreement[]
  search: string
  sort: SortKey
  paidOnly: boolean
  loading: boolean
  tab: Tab
}

type Action =
  | { type: 'data'; payload: Partial<State> }
  | { type: 'search'; v: string }
  | { type: 'sort'; v: SortKey }
  | { type: 'paid'; v: boolean }
  | { type: 'loading'; v: boolean }
  | { type: 'tab'; v: Tab }

const INITIAL: State = {
  period: null,
  companies: [],
  applications: [],
  agreements: [],
  search: '',
  sort: 'match',
  paidOnly: false,
  loading: true,
  tab: 'companies',
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'data':
      return { ...state, ...action.payload }
    case 'search':
      return { ...state, search: action.v }
    case 'sort':
      return { ...state, sort: action.v }
    case 'paid':
      return { ...state, paidOnly: action.v }
    case 'loading':
      return { ...state, loading: action.v }
    case 'tab':
      return { ...state, tab: action.v }
    default:
      return state
  }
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
        <span className={`flex items-center justify-center size-7 rounded-lg ${TONE_BG[tone]}`}>
          <Icon className="size-3.5" />
        </span>
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground tabular-nums">{value}</p>
      {hint && <p className="text-[12px] text-muted-foreground mt-0.5">{hint}</p>}
    </div>
  )
}


export default function StudentInternshipsHub() {
  const t = useTr()
  const [state, dispatch] = useReducer(reducer, INITIAL)

  async function withdraw(id: string) {
    try {
      await internshipsApi.withdrawApplication(id)
      toast.success(t('btn_withdraw'))
      location.reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error')
    }
  }

  async function acceptInvite(id: string) {
    try {
      await internshipsApi.acceptApplication(id)
      toast.success(t('btn_invite_accepted'))
      location.reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error')
    }
  }

  async function rejectInvite(id: string) {
    const reason = prompt(t('dlg_reject_placeholder'))
    if (!reason) return
    try {
      await internshipsApi.rejectApplication(id, reason)
      toast.success(t('btn_invite_rejected'))
      location.reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error')
    }
  }

  useEffect(() => {
    let alive = true
    Promise.all([
      internshipsApi.getActivePeriod(),
      internshipsApi.listCompanies({ sort: state.sort, paid_only: state.paidOnly }),
      internshipsApi.listMyApplications(),
      internshipsApi.listMyAgreements(),
    ])
      .then(([period, companies, applications, agreements]) => {
        if (!alive) return
        dispatch({
          type: 'data',
          payload: { period, companies, applications, agreements },
        })
      })
      .catch((e) => toast.error(e instanceof Error ? e.message : 'Ошибка загрузки'))
      .finally(() => alive && dispatch({ type: 'loading', v: false }))
    return () => {
      alive = false
    }
  }, [state.sort, state.paidOnly])

  const filtered = state.companies.filter((c) =>
    c.name.toLowerCase().includes(state.search.toLowerCase()),
  )

  const metrics = useMemo(() => ({
    companies: state.companies.length,
    applications: state.applications.filter(a => a.status === 'pending' || a.status === 'accepted').length,
    agreements: state.agreements.filter(a => a.status === 'active' || a.status === 'pending_signatures').length,
  }), [state.companies, state.applications, state.agreements])

  const counters: Record<Tab, number> = {
    companies: state.companies.length,
    applications: state.applications.length,
    agreements: state.agreements.length,
  }

  const TABS: { key: Tab; label: string }[] = [
    { key: 'companies', label: t('tab_companies') },
    { key: 'applications', label: t('tab_applications') },
    { key: 'agreements', label: t('tab_agreements') },
  ]

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:p-8 lg:py-10 space-y-6">
        <PeriodBanner period={state.period} />

        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard
            label={t('tab_companies')}
            value={String(metrics.companies)}
            hint="доступно для отклика"
            icon={Building2}
            tone="amber"
          />
          <StatCard
            label={t('tab_applications')}
            value={String(metrics.applications)}
            hint="активные заявки"
            icon={FileText}
            tone="violet"
          />
          <StatCard
            label={t('tab_agreements')}
            value={String(metrics.agreements)}
            hint="действующих договоров"
            icon={HandCoins}
            tone="emerald"
          />
        </div>

        <div className="sticky top-0 z-10 -mx-4 sm:-mx-6 lg:-mx-8 px-4 sm:px-6 lg:px-8 py-3 bg-background/80 backdrop-blur-md space-y-3">
          {state.tab === 'companies' && (
            <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
              <div className="relative">
                <Search className="size-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input aria-label="Поле ввода"
                  value={state.search}
                  onChange={(e) => dispatch({ type: 'search', v: e.target.value })}
                  placeholder={t('filter_skill')}
                  className="w-full h-11 pl-10 pr-3 rounded-xl bg-card border border-border/70 placeholder:text-muted-foreground text-[14px] text-foreground focus:outline-none focus:border-border transition-colors"
                />
              </div>
              <select
                value={state.sort}
                onChange={(e) => dispatch({ type: 'sort', v: e.target.value as SortKey })}
                className="h-11 px-3 rounded-xl bg-card border border-border/70 text-[14px] text-foreground focus:outline-none focus:border-border transition-colors"
              >
                <option value="match">{t('sort_match')}</option>
                <option value="rating">{t('sort_rating')}</option>
                <option value="name">{t('sort_name')}</option>
              </select>
              <button
                type="button"
                onClick={() => dispatch({ type: 'paid', v: !state.paidOnly })}
                className={`h-11 px-4 rounded-xl text-[13px] font-medium transition-colors ${
                  state.paidOnly
                    ? 'bg-foreground text-background'
                    : 'bg-card border border-border/70 text-muted-foreground hover:text-foreground'
                }`}
              >
                {t('filter_paid_only')}
              </button>
            </div>
          )}

          <div className="flex gap-1 overflow-x-auto -mx-2 px-2">
            {TABS.map(tt => {
              const active = state.tab === tt.key
              return (
                <button
                  key={tt.key}
                  type="button"
                  onClick={() => dispatch({ type: 'tab', v: tt.key })}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-3.5 h-9 rounded-lg text-[13px] font-medium transition-all ${
                    active
                      ? 'bg-foreground text-background shadow-sm'
                      : 'text-muted-foreground hover:bg-muted hover:text-foreground'
                  }`}
                >
                  {tt.label}
                  {counters[tt.key] > 0 && (
                    <span className={`text-[11px] tabular-nums font-normal ${active ? 'text-background/70' : 'text-muted-foreground/70'}`}>
                      {counters[tt.key]}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        </div>

        {state.tab === 'companies' && (
          state.loading && filtered.length === 0
            ? <CardsSkeleton />
            : filtered.length === 0
              ? (
                <div className="flex flex-col items-center justify-center text-center py-16 px-4 rounded-2xl border border-border/70 bg-card">
                  <span className="flex items-center justify-center size-12 rounded-2xl bg-muted mb-4">
                    <Building2 className="size-5 text-muted-foreground" />
                  </span>
                  <p className="text-[15px] font-medium text-foreground">{t('empty_companies')}</p>
                </div>
              )
              : (
                <div className="grid gap-3 md:grid-cols-2">
                  {filtered.map((c) => (
                    <CompanyCardItem key={c.user_id} card={c} />
                  ))}
                </div>
              )
        )}

        {state.tab === 'applications' && (
          <ApplicationsList
            items={state.applications}
            viewerRole="student"
            onAccept={acceptInvite}
            onReject={rejectInvite}
            onWithdraw={withdraw}
          />
        )}

        {state.tab === 'agreements' && (
          <StudentAgreementsList
            items={state.agreements}
            onChanged={() => location.reload()}
          />
        )}
      </div>
    </div>
  )
}
