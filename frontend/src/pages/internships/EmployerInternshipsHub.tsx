import { useEffect, useMemo, useReducer } from 'react'
import { GraduationCap, HandCoins, Search, Sparkles, Users } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/src/components/ui/button'
import {
  internshipsApi,
  InternshipAgreement,
  InternshipApplication,
  InternshipPeriod,
  StudentCard,
} from '@/src/lib/internshipsApi'
import { courseLabel } from '@/src/lib/internshipsLabels'
import { useTr } from '@/src/lib/internshipsT'
import PeriodBanner from '@/src/components/internships/PeriodBanner'
import StudentCardItem from '@/src/components/internships/StudentCard'
import CardsSkeleton from '@/src/components/internships/CardsSkeleton'
import RejectReasonDialog from '@/src/components/internships/RejectReasonDialog'
import ApplicationsList from '@/src/components/internships/ApplicationsList'
import EmployerAgreementsList from './_EmployerAgreementsList'

type SortKey = 'match' | 'course' | 'name'
type Tab = 'students' | 'applications' | 'agreements'

const COURSE_OPTIONS: number[] = [2, 3, 4, 6, 7]

interface State {
  period: InternshipPeriod | null
  students: StudentCard[]
  applications: InternshipApplication[]
  agreements: InternshipAgreement[]
  skill: string
  course: string
  sort: SortKey
  rejectId: string | null
  loading: boolean
  tab: Tab
}

type Action =
  | { type: 'data'; payload: Partial<State> }
  | { type: 'skill'; v: string }
  | { type: 'course'; v: string }
  | { type: 'sort'; v: SortKey }
  | { type: 'reject'; id: string | null }
  | { type: 'loading'; v: boolean }
  | { type: 'tab'; v: Tab }

const INITIAL: State = {
  period: null,
  students: [],
  applications: [],
  agreements: [],
  skill: '',
  course: 'any',
  sort: 'match',
  rejectId: null,
  loading: true,
  tab: 'students',
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'data': return { ...state, ...action.payload }
    case 'skill': return { ...state, skill: action.v }
    case 'course': return { ...state, course: action.v }
    case 'sort': return { ...state, sort: action.v }
    case 'reject': return { ...state, rejectId: action.id }
    case 'loading': return { ...state, loading: action.v }
    case 'tab': return { ...state, tab: action.v }
    default: return state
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


export default function EmployerInternshipsHub() {
  const t = useTr()
  const [state, dispatch] = useReducer(reducer, INITIAL)

  useEffect(() => {
    let alive = true
    Promise.all([
      internshipsApi.getActivePeriod(),
      internshipsApi.listStudents({
        skill: state.skill || undefined,
        course: state.course === 'any' ? undefined : Number(state.course),
        sort: state.sort,
      }),
      internshipsApi.listMyApplications(),
      internshipsApi.listMyAgreements(),
    ])
      .then(([period, students, applications, agreements]) => {
        if (!alive) return
        dispatch({ type: 'data', payload: { period, students, applications, agreements } })
      })
      .catch((e) => toast.error(e instanceof Error ? e.message : 'Error'))
      .finally(() => alive && dispatch({ type: 'loading', v: false }))
    return () => { alive = false }
  }, [state.skill, state.course, state.sort])

  async function inviteStudent(student: StudentCard) {
    try {
      await internshipsApi.submitApplication({
        counterparty_id: student.user_id,
        direction: 'company_invite',
      })
      toast.success(t('btn_invited'))
      const updated = await internshipsApi.listStudents({
        skill: state.skill || undefined,
        course: state.course === 'any' ? undefined : Number(state.course),
        sort: state.sort,
      })
      dispatch({ type: 'data', payload: { students: updated } })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error')
    }
  }

  async function accept(id: string) {
    try {
      await internshipsApi.acceptApplication(id)
      toast.success(t('btn_apply_accepted'))
      location.reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error')
    }
  }

  async function reject(reason: string) {
    if (!state.rejectId) return
    await internshipsApi.rejectApplication(state.rejectId, reason)
    toast.success(t('btn_apply_rejected'))
    location.reload()
  }

  const metrics = useMemo(() => ({
    students: state.students.length,
    applications: state.applications.filter(a => a.status === 'pending' || a.status === 'accepted').length,
    agreements: state.agreements.filter(a => a.status === 'active' || a.status === 'pending_signatures').length,
  }), [state.students, state.applications, state.agreements])

  const counters: Record<Tab, number> = {
    students: state.students.length,
    applications: state.applications.length,
    agreements: state.agreements.length,
  }

  const TABS: { key: Tab; label: string }[] = [
    { key: 'students', label: t('tab_students') },
    { key: 'applications', label: t('tab_applications_employer') },
    { key: 'agreements', label: t('tab_agreements') },
  ]

  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:p-8 lg:py-10 space-y-6">
        <PeriodBanner period={state.period} />

        <div className="grid gap-3 sm:grid-cols-3">
          <StatCard
            label={t('tab_students')}
            value={String(metrics.students)}
            hint="доступно для приглашения"
            icon={GraduationCap}
            tone="amber"
          />
          <StatCard
            label={t('tab_applications_employer')}
            value={String(metrics.applications)}
            hint="активные заявки"
            icon={Users}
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
          {state.tab === 'students' && (
            <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
              <div className="relative">
                <Search className="size-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
                <input aria-label="Поле ввода"
                  value={state.skill}
                  onChange={(e) => dispatch({ type: 'skill', v: e.target.value })}
                  placeholder={t('filter_skill')}
                  className="w-full h-11 pl-10 pr-3 rounded-xl bg-card border border-border/70 placeholder:text-muted-foreground text-[14px] text-foreground focus:outline-none focus:border-border transition-colors"
                />
              </div>
              <select
                value={state.course}
                onChange={(e) => dispatch({ type: 'course', v: e.target.value })}
                className="h-11 px-3 rounded-xl bg-card border border-border/70 text-[14px] text-foreground focus:outline-none focus:border-border transition-colors"
              >
                <option value="any">{t('filter_any_course')}</option>
                {COURSE_OPTIONS.map((n) => (
                  <option key={n} value={String(n)}>{courseLabel(n)}</option>
                ))}
              </select>
              <select
                value={state.sort}
                onChange={(e) => dispatch({ type: 'sort', v: e.target.value as SortKey })}
                className="h-11 px-3 rounded-xl bg-card border border-border/70 text-[14px] text-foreground focus:outline-none focus:border-border transition-colors"
              >
                <option value="match">{t('sort_match')}</option>
                <option value="course">{t('sort_course')}</option>
                <option value="name">{t('sort_name')}</option>
              </select>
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

        {state.tab === 'students' && (
          state.loading && state.students.length === 0
            ? <CardsSkeleton />
            : state.students.length === 0
              ? (
                <div className="flex flex-col items-center justify-center text-center py-16 px-4 rounded-2xl border border-border/70 bg-card">
                  <span className="flex items-center justify-center size-12 rounded-2xl bg-muted mb-4">
                    <GraduationCap className="size-5 text-muted-foreground" />
                  </span>
                  <p className="text-[15px] font-medium text-foreground">{t('empty_students')}</p>
                </div>
              )
              : (
                <div className="grid gap-3 md:grid-cols-2">
                  {state.students.map((s) => (
                    <StudentRow key={s.user_id} card={s} onInvite={inviteStudent} />
                  ))}
                </div>
              )
        )}

        {state.tab === 'applications' && (
          <ApplicationsList
            items={state.applications}
            viewerRole="employer"
            onAccept={accept}
            onReject={(id) => dispatch({ type: 'reject', id })}
          />
        )}

        {state.tab === 'agreements' && (
          state.agreements.length === 0
            ? (
              <div className="flex flex-col items-center justify-center text-center py-16 px-4 rounded-2xl border border-border/70 bg-card">
                <span className="flex items-center justify-center size-12 rounded-2xl bg-muted mb-4">
                  <HandCoins className="size-5 text-muted-foreground" />
                </span>
                <p className="text-[15px] font-medium text-foreground">{t('empty_agreements')}</p>
              </div>
            )
            : (
              <EmployerAgreementsList
                items={state.agreements}
                onChanged={() => location.reload()}
              />
            )
        )}

        <RejectReasonDialog
          open={!!state.rejectId}
          onClose={() => dispatch({ type: 'reject', id: null })}
          onSubmit={reject}
        />
      </div>
    </div>
  )
}


function StudentRow({
  card,
  onInvite,
}: {
  card: StudentCard
  onInvite: (card: StudentCard) => void
}) {
  const t = useTr()
  const status = card.invitation_status
  const isPending = status === 'pending'
  const isAccepted = status === 'accepted'
  const isRejected = status === 'rejected' || status === 'withdrawn' || status === 'auto_rejected'
  const label = isPending
    ? t('btn_invited')
    : isAccepted
    ? t('btn_invite_accepted')
    : isRejected
    ? t('btn_invite_rejected')
    : t('btn_invite')
  const disabled = isPending || isAccepted
  return (
    <div className="space-y-2">
      <StudentCardItem card={card} />
      <Button
        size="sm"
        variant={status ? 'secondary' : 'outline'}
        className="w-full"
        disabled={disabled}
        onClick={() => onInvite(card)}
      >
        {label}
      </Button>
    </div>
  )
}
