import { useEffect, useReducer, useState, useCallback } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { AlertTriangle, Calendar, Pencil, RotateCcw, ShieldAlert, User, Users } from 'lucide-react'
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
import { isOverdue } from '@/src/lib/sideJobOverdue'
import { useAppStore } from '@/src/lib/store'

type Tab = 'overview' | 'submissions' | 'applications' | 'assignees' | 'chat' | 'cards'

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

const PRIMARY_NEXT: Record<SideJobStatus, { label: string; next: SideJobStatus } | null> = {
  DRAFT: { label: 'Опубликовать', next: 'PUBLISHED' },
  PUBLISHED: { label: 'Начать подбор', next: 'MATCHING' },
  MATCHING: { label: 'Запустить выполнение', next: 'IN_PROGRESS' },
  IN_PROGRESS: { label: 'Перевести на проверку', next: 'SUBMITTED' },
  SUBMITTED: { label: 'Открыть проверку', next: 'REVIEW' },
  REVIEW: { label: 'Принять', next: 'ACCEPTED' },
  REVISION: { label: 'Вернуть в работу', next: 'IN_PROGRESS' },
  ACCEPTED: { label: 'Закрыть', next: 'CLOSED' },
  PAID: { label: 'Закрыть', next: 'CLOSED' },
  DISPUTED: null,
  ARBITRATION: null,
  RESOLVED: { label: 'Закрыть', next: 'CLOSED' },
  CLOSED: null,
  CANCELLED: null,
}

interface PulseProps {
  job: SideJob
  isEmployer: boolean
  bothSigned: boolean
  onTransition: (next: SideJobStatus) => Promise<void>
  onCancel: () => Promise<void>
  onDispute: () => void
  onAccept: (discountPct: number) => Promise<void>
}


function AcceptInline({ overdue, onAccept }: { overdue: boolean; onAccept: (n: number) => Promise<void> }) {
  const [open, setOpen] = useState(false)
  const [pct, setPct] = useState(overdue ? 10 : 0)
  const [busy, setBusy] = useState(false)

  const fire = async (n: number) => {
    setBusy(true)
    try { await onAccept(n) } finally { setBusy(false) }
  }

  return (
    <div className="space-y-1.5">
      <Button size="sm" className="w-full" onClick={() => fire(0)} disabled={busy}>
        Принять и выплатить (комиссия 2%)
      </Button>
      {!open ? (
        <button
          type="button"
          className="text-[11px] text-muted-foreground hover:underline w-full text-center"
          onClick={() => setOpen(true)}
        >
          Со скидкой за просрочку →
        </button>
      ) : (
        <div className="space-y-1.5 rounded border bg-muted/30 p-2">
          <p className="text-[11px] text-muted-foreground">Скидка за просрочку, %</p>
          <Input
            type="number" min={0} max={100} value={pct}
            onChange={e => setPct(Number(e.target.value || 0))}
          />
          <Button
            size="sm" variant="outline" className="w-full"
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


function Pulse({ job, isEmployer, bothSigned, onTransition, onCancel, onDispute, onAccept }: PulseProps) {
  const primary = PRIMARY_NEXT[job.status]
  const canCancel = !['CLOSED', 'CANCELLED', 'PAID', 'RESOLVED'].includes(job.status)
  const canDispute = ['IN_PROGRESS', 'SUBMITTED', 'REVIEW', 'REVISION', 'ACCEPTED'].includes(job.status)
  const canSendBack = job.status === 'REVIEW' && isEmployer
  const showAccept = job.status === 'REVIEW' && isEmployer
  const overdue = isOverdue(job)
  return (
    <div className="rounded-lg border bg-card p-4 space-y-3">
      {overdue && (
        <div className="flex items-start gap-2 rounded-md border border-red-500/40 bg-red-500/10 text-red-500 p-2 text-xs">
          <AlertTriangle className="w-3.5 h-3.5 mt-0.5 shrink-0" />
          <p>Дедлайн просрочен — можно принять со скидкой как компенсацию за задержку.</p>
        </div>
      )}
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Calendar className="w-3.5 h-3.5" />
        {job.deadline ? `Дедлайн ${new Date(job.deadline).toLocaleString('ru')}` : 'Без дедлайна'}
      </div>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        {job.assignment_kind === 'group' ? <Users className="w-3.5 h-3.5" /> : <User className="w-3.5 h-3.5" />}
        {job.assignment_kind === 'group' ? 'Групповая задача' : 'Индивидуальная задача'}
      </div>
      <div className="space-y-1.5 pt-2 border-t">
        {showAccept && (
          <AcceptInline overdue={overdue} onAccept={onAccept} />
        )}
        {!showAccept && primary && bothSigned && isEmployer && (
          <Button size="sm" className="w-full" onClick={() => onTransition(primary.next)}>
            {primary.label}
          </Button>
        )}
        {canSendBack && (
          <Button size="sm" variant="outline" className="w-full" onClick={() => onTransition('REVISION')}>
            <RotateCcw className="w-3.5 h-3.5 mr-1" />На доработку
          </Button>
        )}
        {canDispute && (
          <Button size="sm" variant="outline" className="w-full" onClick={onDispute}>
            <ShieldAlert className="w-3.5 h-3.5 mr-1" />Открыть спор
          </Button>
        )}
        {canCancel && isEmployer && (
          <Button size="sm" variant="ghost" className="w-full" onClick={onCancel}>
            Отменить задачу
          </Button>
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
    <div className="rounded-lg border p-3 space-y-2 bg-red-50/40 border-red-200">
      <p className="text-sm font-medium">Открыть спор</p>
      <textarea
        value={desc}
        onChange={e => setDesc(e.target.value)}
        rows={4}
        className="w-full rounded-md border border-input bg-background p-2 text-sm"
        placeholder="Опишите проблему: что не так, чего ждёте от другой стороны"
      />
      <div className="flex gap-2">
        <Button size="sm" variant="destructive" onClick={submit} disabled={busy}>
          Открыть спор
        </Button>
        <Button size="sm" variant="ghost" onClick={onClose}>Отмена</Button>
      </div>
    </div>
  )
}

interface OverviewProps {
  job: SideJob
}

function Overview({ job }: OverviewProps) {
  return (
    <div className="space-y-3">
      <p className="whitespace-pre-wrap text-sm">{job.description}</p>
      {job.compensation?.note && (
        <p className="text-sm text-muted-foreground italic">К оплате: {job.compensation.note}</p>
      )}
    </div>
  )
}


function SideJobSkeleton() {
  return (
    <div className="max-w-6xl mx-auto p-6 space-y-5 animate-pulse">
      <div className="space-y-3">
        <div className="h-6 w-1/3 rounded bg-muted" />
        <div className="flex gap-2">
          <div className="h-5 w-20 rounded-full bg-muted" />
          <div className="h-5 w-20 rounded-full bg-muted" />
          <div className="h-5 w-20 rounded-full bg-muted" />
        </div>
        <div className="h-2 w-full rounded bg-muted/60" />
      </div>
      <div className="grid gap-5 lg:grid-cols-[1fr_280px]">
        <div className="space-y-3">
          <div className="h-9 w-full rounded bg-muted/60" />
          <div className="h-32 rounded-lg border bg-muted/30" />
          <div className="h-24 rounded-lg border bg-muted/30" />
        </div>
        <div className="space-y-3">
          <div className="h-24 rounded-lg border bg-muted/30" />
          <div className="h-32 rounded-lg border bg-muted/30" />
          <div className="h-24 rounded-lg border bg-muted/30" />
        </div>
      </div>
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

  if (!id) return null
  const { job, handshakes, cards, invitation } = state
  if (!job) return <SideJobSkeleton />

  const isEmployer = job.employer_id === user?.id
  const party = isEmployer ? 'employer' : 'student'
  const bothSigned = handshakes.length >= 2
  const canRate = ['ACCEPTED', 'PAID', 'CLOSED', 'RESOLVED'].includes(job.status)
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

  return (
    <div className="max-w-6xl mx-auto p-6 space-y-5">
      <div className="space-y-2">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold">{job.title}</h1>
            <div className="flex flex-wrap items-center gap-1.5 mt-1">
              <StatusPill status={job.status} size="md" />
              <TemplateBadge template={job.template} />
              <ModeBadge mode={job.mode} />
            </div>
          </div>
          {isEmployer && job.status === 'DRAFT' && (
            <Button size="sm" variant="outline" onClick={() => navigate(`/employer/side-jobs/${id}/edit`)}>
              <Pencil className="w-3.5 h-3.5 mr-1" />Редактировать
            </Button>
          )}
        </div>
        <TimelineStepper status={job.status} />
      </div>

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

      <div className={`grid gap-5 ${isWideTab ? 'lg:grid-cols-1' : 'lg:grid-cols-[1fr_280px]'}`}>
        <div className="space-y-4 min-w-0">
          <div className="flex flex-wrap gap-1 border-b">
            {TABS.map(t => (
              <button
                key={t.key}
                type="button"
                onClick={() => setTab(t.key)}
                className={`px-3 py-2 text-sm font-medium border-b-2 -mb-px transition-colors ${
                  tab === t.key ? 'border-primary text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'
                }`}
              >
                {t.label}
              </button>
            ))}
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
                <p className="text-sm text-muted-foreground rounded-lg border border-dashed p-6 text-center">
                  Чат откроется после подписания НЭП обеими сторонами.
                </p>
              )
          )}

          {tab === 'cards' && (
            bothSigned
              ? <Kanban
                  jobId={id}
                  cards={cards}
                  onReorder={handleReorder}
                  onCardUpdated={c => dispatch({ type: 'card_updated', card: c })}
                  onCardAdded={c => dispatch({ type: 'card_added', card: c })}
                />
              : (
                <p className="text-sm text-muted-foreground rounded-lg border border-dashed p-6 text-center">
                  Канбан-доска откроется после подписания НЭП обеими сторонами.
                </p>
              )
          )}
        </div>

        {!isWideTab && (
          <aside className="space-y-3">
            <BudgetCard job={job} />
            {rateeId && (
              <div className="space-y-1">
                <p className="text-xs uppercase tracking-wide text-muted-foreground">
                  {isEmployer ? 'Студент' : 'Работодатель'}
                </p>
                <ReputationBadge userId={rateeId} variant="full" />
              </div>
            )}
            <EscrowPanel job={job} isEmployer={isEmployer} />
            {!isEmployer && <StudentWalletCard />}
            <Pulse
              job={job}
              isEmployer={isEmployer}
              bothSigned={bothSigned}
              onTransition={transition}
              onCancel={cancel}
              onDispute={() => setShowDispute(true)}
              onAccept={accept}
            />
          </aside>
        )}
      </div>

      {canRate && !showRating && (
        <Button variant="outline" onClick={() => setShowRating(true)}>Оставить оценку</Button>
      )}
      {canRate && showRating && (
        <RatingDialog
          jobId={id}
          rateeId={rateeId}
          rateeName={isEmployer ? 'студента' : 'работодателя'}
          onDone={() => setShowRating(false)}
        />
      )}
    </div>
  )
}
