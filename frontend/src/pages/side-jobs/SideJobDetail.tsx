import { useEffect, useReducer, useState, useCallback } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import {
  AlertTriangle, ArrowLeft, Calendar, Pencil, RotateCcw, ShieldAlert, User, Users,
} from 'lucide-react'
import { toast } from 'sonner'
import {
  sideJobApi,
  SideJob,
  SideJobHandshake,
  SideJobInvitation,
  KanbanCard,
  SideJobStatus,
} from '@/src/lib/sideJobApi'
import Kanban from '@/src/components/side-jobs/Kanban'
import HandshakeBanner from '@/src/components/side-jobs/HandshakeBanner'
import InvitationBanner from '@/src/components/side-jobs/InvitationBanner'
import RatingDialog from '@/src/components/side-jobs/RatingDialog'
import StatusPill from '@/src/components/side-jobs/StatusPill'
import TimelineStepper from '@/src/components/side-jobs/TimelineStepper'
import TemplateBadge from '@/src/components/side-jobs/TemplateBadge'
import ModeBadge from '@/src/components/side-jobs/ModeBadge'
import BudgetCard from '@/src/components/side-jobs/BudgetCard'
import SubmissionsPanel from '@/src/components/side-jobs/SubmissionsPanel'
import ApplicationsPanel from '@/src/components/side-jobs/ApplicationsPanel'
import AssigneesPanel from '@/src/components/side-jobs/AssigneesPanel'
import SideJobChat from '@/src/components/side-jobs/SideJobChat'
import EscrowPanel from '@/src/components/side-jobs/EscrowPanel'
import ReputationBadge from '@/src/components/side-jobs/ReputationBadge'
import StudentWalletCard from '@/src/components/side-jobs/StudentWalletCard'
import OverdueActionPanel from '@/src/components/side-jobs/OverdueActionPanel'
import { isOverdue } from '@/src/lib/sideJobOverdue'
import { useAppStore } from '@/src/lib/store'
import { useSideJobNotifications } from '@/src/hooks/useSideJobNotifications'

type Tab = 'overview' | 'submissions' | 'applications' | 'assignees' | 'chat' | 'cards'

// Which notification bucket each tab consumes (drives per-tab badges + mark-read).
const TAB_BUCKET: Record<Tab, 'chat' | 'submissions' | 'overview'> = {
  overview: 'overview', applications: 'overview', assignees: 'overview',
  cards: 'overview', submissions: 'submissions', chat: 'chat',
}

interface State {
  job: SideJob | null
  handshakes: SideJobHandshake[]
  cards: KanbanCard[]
  invitation: SideJobInvitation | null
  loading: boolean
}

type Action =
  | { type: 'loaded'; job: SideJob; handshakes: SideJobHandshake[]; cards: KanbanCard[]; invitation: SideJobInvitation | null }
  | { type: 'job'; job: SideJob }
  | { type: 'handshake'; hs: SideJobHandshake }
  | { type: 'card_updated'; card: KanbanCard }
  | { type: 'card_added'; card: KanbanCard }

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'loaded': return { ...a, loading: false }
    case 'job': return { ...s, job: a.job }
    case 'handshake': return { ...s, handshakes: [...s.handshakes.filter(h => h.party !== a.hs.party), a.hs] }
    case 'card_updated': return { ...s, cards: s.cards.map(c => c.id === a.card.id ? a.card : c) }
    case 'card_added': return { ...s, cards: [...s.cards, a.card] }
    default: return s
  }
}

const INITIAL: State = { job: null, handshakes: [], cards: [], invitation: null, loading: true }

const TABS: { key: Tab; label: string }[] = [
  { key: 'overview', label: 'Обзор' },
  { key: 'submissions', label: 'Работы' },
  { key: 'applications', label: 'Заявки' },
  { key: 'assignees', label: 'Участники' },
  { key: 'chat', label: 'Чат' },
  { key: 'cards', label: 'Канбан' },
]

// Lifecycle is driven automatically — employer never «pushes» the FSM forward.
// The only manual employer action left is closing a finished job.
const PRIMARY_NEXT: Record<SideJobStatus, { label: string; next: SideJobStatus } | null> = {
  DRAFT: null,
  PUBLISHED: null,
  MATCHING: null,
  IN_PROGRESS: null,
  SUBMITTED: null,
  REVIEW: null,
  REVISION: null,
  ACCEPTED: { label: 'Закрыть', next: 'CLOSED' },
  PAID: { label: 'Закрыть', next: 'CLOSED' },
  DISPUTED: null,
  ARBITRATION: null,
  RESOLVED: { label: 'Закрыть', next: 'CLOSED' },
  CLOSED: null,
  CANCELLED: null,
}

interface AcceptInlineProps {
  overdue: boolean
  onAccept: (n: number) => Promise<void>
}

function AcceptInline({ overdue, onAccept }: AcceptInlineProps) {
  const [open, setOpen] = useState(false)
  const [pct, setPct] = useState(overdue ? 10 : 0)
  const [busy, setBusy] = useState(false)

  const fire = async (n: number) => {
    setBusy(true)
    try { await onAccept(n) } finally { setBusy(false) }
  }

  return (
    <div className="space-y-1.5">
      <Button size="sm" className="w-full rounded-xl" onClick={() => fire(0)} disabled={busy}>
        Принять и выплатить
      </Button>
      <p className="text-[11px] text-muted-foreground text-center">Комиссия платформы 2%</p>
      {!open ? (
        <button
          type="button"
          className="text-[11px] text-muted-foreground hover:text-foreground w-full text-center"
          onClick={() => setOpen(true)}
        >
          Со скидкой за просрочку →
        </button>
      ) : (
        <div className="space-y-1.5 rounded-xl bg-muted/40 p-2.5">
          <p className="text-[11px] text-muted-foreground">Скидка за просрочку, %</p>
          <Input
            type="number" min={0} max={100} value={pct}
            onChange={e => setPct(Number(e.target.value || 0))}
            className="h-8"
          />
          <Button
            size="sm" variant="outline" className="w-full rounded-xl"
            disabled={busy || pct <= 0}
            onClick={() => fire(pct)}
          >
            Принять со скидкой {pct}%
          </Button>
        </div>
      )}
    </div>
  )
}

interface PulseProps {
  job: SideJob
  isEmployer: boolean
  bothSigned: boolean
  hasPrimaryCard: boolean
  onTransition: (next: SideJobStatus) => Promise<void>
  onCancel: () => Promise<void>
  onDispute: () => void
  onAccept: (discountPct: number) => Promise<void>
  onJobUpdated: (job: SideJob) => void
}

function Pulse({
  job, isEmployer, bothSigned, hasPrimaryCard,
  onTransition, onCancel, onDispute, onAccept, onJobUpdated,
}: PulseProps) {
  const primary = PRIMARY_NEXT[job.status]
  const canCancel = !['CLOSED', 'CANCELLED', 'PAID', 'RESOLVED'].includes(job.status)
  const canDispute = ['IN_PROGRESS', 'SUBMITTED', 'REVIEW', 'REVISION', 'ACCEPTED'].includes(job.status)
  const canSendBack = job.status === 'REVIEW' && isEmployer
  const showAccept = job.status === 'REVIEW' && isEmployer
  const overdue = isOverdue(job)
  const hideStudentControls = hasPrimaryCard && !isEmployer
  return (
    <div className="rounded-2xl bg-muted/40 p-4 space-y-3">
      {overdue && isEmployer && (
        <OverdueActionPanel job={job} onUpdated={onJobUpdated} />
      )}
      {overdue && !isEmployer && (
        <div className="flex items-start gap-2 rounded-xl bg-amber-50 text-amber-900 p-2.5 text-xs">
          <AlertTriangle className="size-3.5 mt-0.5 shrink-0" />
          <p>Дедлайн просрочен: дождитесь решения работодателя.</p>
        </div>
      )}
      <div className="space-y-1 text-xs text-muted-foreground">
        <div className="flex items-center gap-2">
          <Calendar className="size-3.5" />
          {job.deadline ? new Date(job.deadline).toLocaleString('ru') : 'Без дедлайна'}
        </div>
        <div className="flex items-center gap-2">
          {job.assignment_kind === 'group' ? <Users className="size-3.5" /> : <User className="size-3.5" />}
          {job.assignment_kind === 'group' ? 'Групповая задача' : 'Индивидуальная'}
        </div>
      </div>
      <div className="space-y-1.5 pt-3 border-t border-border/50">
        {showAccept && !overdue && (
          <AcceptInline overdue={overdue} onAccept={onAccept} />
        )}
        {!showAccept && primary && bothSigned && isEmployer && (
          <Button size="sm" className="w-full rounded-xl" onClick={() => onTransition(primary.next)}>
            {primary.label}
          </Button>
        )}
        {canSendBack && !overdue && (
          <Button size="sm" variant="outline" className="w-full rounded-xl" onClick={() => onTransition('REVISION')}>
            <RotateCcw className="size-3.5 mr-1" />На доработку
          </Button>
        )}
        {canDispute && (
          <Button size="sm" variant="outline" className="w-full rounded-xl" onClick={onDispute}>
            <ShieldAlert className="size-3.5 mr-1" />Открыть спор
          </Button>
        )}
        {canCancel && isEmployer && (
          <Button size="sm" variant="ghost" className="w-full rounded-xl text-muted-foreground" onClick={onCancel}>
            Отменить задачу
          </Button>
        )}
        {hideStudentControls && (
          <p className="text-[11px] text-muted-foreground text-center pt-1">
            Управляйте задачей перетаскиванием карточки на канбане.
          </p>
        )}
      </div>
    </div>
  )
}

interface DisputeFormProps {
  jobId: string
  onClose: () => void
  onCreated: () => void
}

function DisputeForm({ jobId, onClose, onCreated }: DisputeFormProps) {
  const [desc, setDesc] = useState('')
  const [busy, setBusy] = useState(false)
  const submit = async () => {
    if (desc.trim().length < 10) return toast.error('Опишите проблему (10+ символов)')
    setBusy(true)
    try {
      await sideJobApi.fileDispute(jobId, { category: 'other', description: desc.trim() })
      toast.success('Спор открыт')
      onCreated()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Ошибка') }
    finally { setBusy(false) }
  }
  return (
    <div className="rounded-2xl bg-rose-50/60 dark:bg-amber-500/10 p-4 space-y-3">
      <div className="flex items-center gap-2">
        <ShieldAlert className="size-4 text-rose-700 dark:text-amber-300" />
        <p className="text-sm font-medium text-rose-900 dark:text-amber-200">Открыть спор</p>
      </div>
      <textarea aria-label="Что не так и чего вы ждёте от другой стороны?"
        value={desc}
        onChange={e => setDesc(e.target.value)}
        rows={4}
        className="w-full rounded-xl bg-white dark:bg-card p-3 text-sm placeholder:text-muted-foreground/70 focus:outline-none"
        placeholder="Что не так и чего вы ждёте от другой стороны?"
      />
      <div className="flex gap-2">
        <Button size="sm" variant="destructive" className="rounded-xl" onClick={submit} disabled={busy}>
          Отправить
        </Button>
        <Button size="sm" variant="ghost" className="rounded-xl" onClick={onClose}>Отмена</Button>
      </div>
    </div>
  )
}

interface OverviewProps {
  job: SideJob
}

function Overview({ job }: OverviewProps) {
  return (
    <div className="space-y-3 max-w-[680px]">
      <p className="whitespace-pre-wrap text-[15px] leading-relaxed text-foreground/90">{job.description}</p>
      {job.compensation?.note && (
        <p className="text-sm text-muted-foreground italic">К оплате: {job.compensation.note}</p>
      )}
    </div>
  )
}

function SideJobSkeleton() {
  return (
    <div className="max-w-6xl mx-auto px-4 sm:p-6 space-y-5 animate-pulse">
      <div className="space-y-3">
        <div className="h-7 w-1/2 rounded-lg bg-muted/40" />
        <div className="flex gap-2">
          <div className="h-4 w-16 rounded bg-muted/40" />
          <div className="h-4 w-16 rounded bg-muted/40" />
        </div>
        <div className="h-1.5 w-full rounded-full bg-muted/40" />
      </div>
      <div className="grid gap-5 lg:grid-cols-[1fr_300px]">
        <div className="space-y-3">
          <div className="h-9 w-full rounded-xl bg-muted/30" />
          <div className="h-32 rounded-2xl bg-muted/30" />
        </div>
        <div className="space-y-3">
          <div className="h-24 rounded-2xl bg-muted/30" />
          <div className="h-32 rounded-2xl bg-muted/30" />
        </div>
      </div>
    </div>
  )
}

interface SidebarProps {
  job: SideJob
  isEmployer: boolean
  rateeId: string
  bothSigned: boolean
  hasPrimaryCard: boolean
  onTransition: (next: SideJobStatus) => Promise<void>
  onCancel: () => Promise<void>
  onDispute: () => void
  onAccept: (discountPct: number) => Promise<void>
  onJobUpdated: (job: SideJob) => void
}

function Sidebar(props: SidebarProps) {
  const { job, isEmployer, rateeId } = props
  return (
    <div className="space-y-3">
      <BudgetCard job={job} />
      {rateeId && (
        <div className="rounded-2xl bg-muted/40 p-4 space-y-2">
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
            {isEmployer ? 'Студент' : 'Работодатель'}
          </p>
          <ReputationBadge userId={rateeId} variant="full" />
        </div>
      )}
      <EscrowPanel job={job} isEmployer={isEmployer} />
      {!isEmployer && <StudentWalletCard />}
      <Pulse {...props} />
    </div>
  )
}

export default function SideJobDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const user = useAppStore(s => s.user)
  const [state, dispatch] = useReducer(reducer, INITIAL)
  const [tab, setTab] = useState<Tab>('overview')
  const [showRating, setShowRating] = useState(false)
  const [showDispute, setShowDispute] = useState(false)

  const { forJob, markJobRead } = useSideJobNotifications()

  const load = useCallback(async () => {
    if (!id) return
    try {
      const [job, handshakes, cards, invitation] = await Promise.all([
        sideJobApi.get(id),
        sideJobApi.getHandshakes(id).catch(() => [] as SideJobHandshake[]),
        sideJobApi.listCards(id).catch(() => [] as KanbanCard[]),
        sideJobApi.myInvitation(id).catch(() => null),
      ])
      dispatch({ type: 'loaded', job, handshakes, cards, invitation })
    } catch {
      toast.error('Ошибка загрузки')
    }
  }, [id])

  useEffect(() => { load() }, [load])

  // Viewing a tab clears only that source's unread — so the badges tell you
  // where new activity came from (chat / работы / оценка) before you open it.
  useEffect(() => { if (id) markJobRead(id, TAB_BUCKET[tab]) }, [id, tab, markJobRead])

  if (!id) return null
  const { job, handshakes, cards, invitation } = state
  if (!job) return <SideJobSkeleton />

  const isEmployer = job.employer_id === user?.id
  const party = isEmployer ? 'employer' : 'student'
  const bothSigned = handshakes.length >= 2
  // Rating opens only once the job is fully closed — not on ACCEPTED/PAID.
  const canRate = ['CLOSED', 'RESOLVED'].includes(job.status)
  const canSubmit = ['IN_PROGRESS', 'SUBMITTED', 'REVIEW', 'REVISION'].includes(job.status)

  const transition = async (next: SideJobStatus) => {
    try {
      const updated = await sideJobApi.transition(id, next)
      dispatch({ type: 'job', job: updated })
      toast.success(`Статус: ${updated.status}`)
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Ошибка') }
  }

  const accept = async (discountPct: number) => {
    try {
      const updated = await sideJobApi.accept(id, { discount_pct: discountPct })
      dispatch({ type: 'job', job: updated })
      toast.success(discountPct > 0 ? `Принято со скидкой ${discountPct}%` : 'Работа принята, выплата проведена')
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Ошибка') }
  }

  const cancel = async () => {
    if (!confirm('Точно отменить задачу?')) return
    await transition('CANCELLED')
  }

  const handleReorder = async (
    cardId: number, column: 'todo' | 'in_progress' | 'done', beforeId?: number, afterId?: number,
  ) => {
    const original = state.cards.find(c => c.id === cardId)
    if (original && original.column_name !== column) {
      dispatch({ type: 'card_updated', card: { ...original, column_name: column } })
    }
    try {
      const updated = await sideJobApi.reorderCard(id, {
        card_id: cardId, column_name: column, before_id: beforeId, after_id: afterId,
      })
      dispatch({ type: 'card_updated', card: updated })
      if (column === 'done' && original?.column_name !== 'done' && !isEmployer) {
        toast.message('Загрузите файлы работы в разделе «Работы»')
        setTab('submissions')
      }
    } catch (e) {
      if (original) dispatch({ type: 'card_updated', card: original })
      toast.error(e instanceof Error ? e.message : 'Не удалось переместить')
    }
  }

  const rateeId = isEmployer ? (job.assigned_student_id ?? '') : job.employer_id
  const isWideTab = tab === 'cards' || tab === 'chat'
  const hasPrimaryCard = cards.some(c => c.is_primary)
  const backTo = isEmployer ? '/employer/side-jobs' : '/side-jobs'

  return (
    <div className="max-w-6xl mx-auto px-4 sm:p-6 space-y-5 pb-24 lg:pb-6">
      <button
        type="button"
        onClick={() => navigate(backTo)}
        className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />К списку
      </button>

      <header className="space-y-3">
        <div className="flex items-start justify-between gap-3">
          <div className="space-y-2 min-w-0">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight leading-tight">{job.title}</h1>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5 text-xs">
              <StatusPill status={job.status} size="md" />
              <TemplateBadge template={job.template} />
              <ModeBadge mode={job.mode} />
            </div>
          </div>
          {isEmployer && job.status === 'DRAFT' && (
            <button
              type="button"
              onClick={() => navigate(`/employer/side-jobs/${id}/edit`)}
              className="shrink-0 inline-flex items-center gap-1.5 px-3 h-8 rounded-xl bg-muted/60 hover:bg-muted text-sm font-medium text-foreground"
            >
              <Pencil className="size-3.5" />Изменить
            </button>
          )}
        </div>
        <TimelineStepper status={job.status} />
      </header>

      {invitation?.status === 'pending' && !isEmployer && (
        <InvitationBanner
          jobId={id}
          onAccepted={load}
          onDeclined={() => navigate('/side-jobs')}
        />
      )}

      <HandshakeBanner
        jobId={id}
        party={party}
        handshakes={handshakes}
        onSigned={hs => dispatch({ type: 'handshake', hs })}
        job={job}
        userEmail={user?.email ?? ''}
      />

      {showDispute && (
        <DisputeForm jobId={id} onClose={() => setShowDispute(false)} onCreated={() => { setShowDispute(false); load() }} />
      )}

      <div className={`grid gap-6 ${isWideTab ? 'lg:grid-cols-1' : 'lg:grid-cols-[1fr_300px]'}`}>
        <div className="space-y-4 min-w-0">
          <div className="flex gap-0.5 overflow-x-auto -mx-4 px-4 sm:mx-0 sm:px-0 border-b border-border/50">
            {TABS.map(t => {
              const bucket = TAB_BUCKET[t.key]
              const unread = bucket === 'overview' ? 0 : forJob(id)[bucket]
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setTab(t.key)}
                  className={`shrink-0 inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
                    tab === t.key
                      ? 'border-foreground text-foreground'
                      : 'border-transparent text-muted-foreground hover:text-foreground'
                  }`}
                >
                  {t.label}
                  {unread > 0 && (
                    <span className="flex min-w-[18px] h-[18px] items-center justify-center rounded-full bg-red-500 dark:bg-yellow-500 px-1 text-[10px] font-semibold text-white dark:text-black">
                      {unread > 99 ? '99+' : unread}
                    </span>
                  )}
                </button>
              )
            })}
          </div>

          {tab === 'overview' && <Overview job={job} />}

          {tab === 'submissions' && (
            <SubmissionsPanel
              job={job}
              isEmployer={isEmployer}
              canSubmit={canSubmit && bothSigned}
              bothSigned={bothSigned}
            />
          )}

          {tab === 'applications' && (
            isEmployer
              ? <ApplicationsPanel job={job} isEmployer={true} />
              : <ApplicationsPanel job={job} isEmployer={false} />
          )}

          {tab === 'assignees' && (
            <AssigneesPanel job={job} isEmployer={isEmployer} />
          )}

          {tab === 'chat' && (
            bothSigned
              ? <SideJobChat jobId={id} selfId={user?.id} />
              : (
                <p className="text-sm text-muted-foreground rounded-2xl bg-muted/40 p-6 text-center">
                  Чат откроется после подписания НЭП обеими сторонами.
                </p>
              )
          )}

          {tab === 'cards' && (
            bothSigned
              ? <Kanban
                  jobId={id}
                  cards={cards}
                  currentUserId={user?.id}
                  overdue={!!job.is_overdue || isOverdue(job)}
                  canAddCards={!hasPrimaryCard || cards.some(c => !c.is_primary) || isEmployer}
                  onReorder={handleReorder}
                  onCardUpdated={c => dispatch({ type: 'card_updated', card: c })}
                  onCardAdded={c => dispatch({ type: 'card_added', card: c })}
                />
              : (
                <p className="text-sm text-muted-foreground rounded-2xl bg-muted/40 p-6 text-center">
                  Канбан-доска откроется после подписания НЭП обеими сторонами.
                </p>
              )
          )}
        </div>

        {!isWideTab && (
          <aside className="lg:block">
            <details className="lg:hidden rounded-2xl bg-muted/40 [&_summary]:list-none">
              <summary className="flex items-center justify-between px-4 py-3 cursor-pointer text-sm font-medium">
                Бюджет, действия и контрагент
                <span className="text-muted-foreground text-xs">Показать</span>
              </summary>
              <div className="px-3 pb-3 pt-1">
                <Sidebar
                  job={job}
                  isEmployer={isEmployer}
                  rateeId={rateeId}
                  bothSigned={bothSigned}
                  hasPrimaryCard={hasPrimaryCard}
                  onTransition={transition}
                  onCancel={cancel}
                  onDispute={() => setShowDispute(true)}
                  onAccept={accept}
                  onJobUpdated={j => dispatch({ type: 'job', job: j })}
                />
              </div>
            </details>
            <div className="hidden lg:block">
              <Sidebar
                job={job}
                isEmployer={isEmployer}
                rateeId={rateeId}
                bothSigned={bothSigned}
                hasPrimaryCard={hasPrimaryCard}
                onTransition={transition}
                onCancel={cancel}
                onDispute={() => setShowDispute(true)}
                onAccept={accept}
                onJobUpdated={j => dispatch({ type: 'job', job: j })}
              />
            </div>
          </aside>
        )}
      </div>

      {canRate && !showRating && (
        <div className="flex justify-center">
          <Button
            variant="outline"
            className="rounded-xl w-full max-w-md mx-auto"
            onClick={() => setShowRating(true)}
          >
            Оставить оценку
          </Button>
        </div>
      )}
      {canRate && showRating && (
        <div className="w-full max-w-md mx-auto">
          <RatingDialog
            jobId={id}
            rateeId={rateeId}
            rateeName={isEmployer ? 'студента' : 'работодателя'}
            onDone={() => setShowRating(false)}
          />
        </div>
      )}
    </div>
  )
}
