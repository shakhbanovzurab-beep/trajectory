import { useEffect, useState, useCallback } from 'react'
import { useParams, Link } from 'react-router-dom'
import { ArrowLeft, ShieldAlert, AlertTriangle } from 'lucide-react'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { Textarea } from '@/src/components/ui/textarea'
import { sideJobApi, SideJob, SideJobDispute, SideJobStatus } from '@/src/lib/sideJobApi'
import {
  adminSideJobApi,
  AuditEntry,
  DisputeResolveInput,
} from '@/src/lib/adminSideJobApi'
import StatusPill from '@/src/components/side-jobs/StatusPill'
import { toast } from 'sonner'

const STATUSES: SideJobStatus[] = [
  'DRAFT', 'PUBLISHED', 'MATCHING', 'IN_PROGRESS', 'SUBMITTED', 'REVIEW',
  'REVISION', 'ACCEPTED', 'PAID', 'CLOSED', 'CANCELLED',
  'DISPUTED', 'ARBITRATION', 'RESOLVED',
]

const OUTCOMES: DisputeResolveInput['resolution_outcome'][] = [
  'refund_full', 'refund_partial', 'pay_in_full', 'split', 'reassign', 'no_action',
]

const OUTCOME_LABEL: Record<DisputeResolveInput['resolution_outcome'], string> = {
  refund_full: 'Полный возврат',
  refund_partial: 'Частичный возврат',
  pay_in_full: 'Выплатить полностью',
  split: 'Разделить',
  reassign: 'Переназначить',
  no_action: 'Без действий',
}


interface DisputeCardProps {
  dispute: SideJobDispute
  onResolved: () => void
}

function DisputeCard({ dispute, onResolved }: DisputeCardProps) {
  const [outcome, setOutcome] = useState<DisputeResolveInput['resolution_outcome']>('no_action')
  const [text, setText] = useState('')
  const [refund, setRefund] = useState('')
  const [busy, setBusy] = useState(false)

  const isResolved = dispute.status === 'resolved'

  const submit = async () => {
    if (text.trim().length < 10) return toast.error('Опишите решение (10+ символов)')
    setBusy(true)
    try {
      const refundAmount = ['refund_full', 'refund_partial'].includes(outcome) && refund
        ? Number(refund)
        : null
      await adminSideJobApi.resolveDispute(dispute.id, {
        resolution_text: text.trim(),
        resolution_outcome: outcome,
        refund_amount: refundAmount,
      })
      toast.success('Спор разрешён')
      onResolved()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка')
    } finally {
      setBusy(false)
    }
  }

  const assignToSelf = async () => {
    setBusy(true)
    try { await adminSideJobApi.assignDispute(dispute.id); onResolved() }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Ошибка') }
    finally { setBusy(false) }
  }

  return (
    <div className="rounded-lg border p-4 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div>
          <p className="text-sm font-medium">
            <ShieldAlert className="size-4 inline mr-1 text-red-700" />
            {dispute.category} · {dispute.status}
          </p>
          <p className="text-xs text-muted-foreground">
            Открыт {new Date(dispute.created_at).toLocaleString('ru')} · инициатор {dispute.initiator_id.slice(0, 8)}…
          </p>
        </div>
        {!isResolved && !dispute.assigned_admin_id && (
          <Button size="sm" variant="outline" onClick={assignToSelf} disabled={busy}>
            Взять на себя
          </Button>
        )}
      </div>

      <p className="text-sm whitespace-pre-wrap">{dispute.description}</p>

      {isResolved && (
        <div className="rounded bg-emerald-50 border border-emerald-200 p-2 text-sm space-y-1">
          <p className="font-medium text-emerald-800">
            {OUTCOME_LABEL[(dispute.resolution_outcome ?? 'no_action') as DisputeResolveInput['resolution_outcome']]}
          </p>
          {dispute.resolution_text && (
            <p className="text-xs text-emerald-900 whitespace-pre-wrap">{dispute.resolution_text}</p>
          )}
        </div>
      )}

      {!isResolved && (
        <div className="space-y-2 pt-2 border-t">
          <select
            value={outcome}
            onChange={e => setOutcome(e.target.value as DisputeResolveInput['resolution_outcome'])}
            className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
          >
            {OUTCOMES.map(o => <option key={o} value={o}>{OUTCOME_LABEL[o]}</option>)}
          </select>
          {['refund_full', 'refund_partial'].includes(outcome) && (
            <Input
              type="number"
              value={refund}
              onChange={e => setRefund(e.target.value)}
              placeholder="Сумма возврата, ₽"
            />
          )}
          <Textarea
            value={text}
            onChange={e => setText(e.target.value)}
            rows={3}
            placeholder="Решение администратора (минимум 10 символов)"
          />
          <Button size="sm" onClick={submit} disabled={busy}>
            {busy ? 'Применение…' : 'Разрешить спор'}
          </Button>
        </div>
      )}
    </div>
  )
}


interface ForceStatePanelProps {
  job: SideJob
  onChanged: (updated: SideJob) => void
}

function ForceStatePanel({ job, onChanged }: ForceStatePanelProps) {
  const [target, setTarget] = useState<SideJobStatus | ''>('')
  const [reason, setReason] = useState('')
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)

  const apply = async () => {
    if (!target) return
    setBusy(true)
    try {
      const updated = await adminSideJobApi.forceState(job.id, target as SideJobStatus, reason || undefined)
      toast.success(`Статус изменён: ${updated.status}`)
      onChanged(updated)
      setConfirming(false); setTarget(''); setReason('')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-lg border p-4 space-y-2">
      <div className="flex items-center gap-2 text-xs uppercase tracking-wide text-muted-foreground">
        <AlertTriangle className="size-3.5" />Force-state (запись в audit log)
      </div>
      <select
        value={target}
        onChange={e => setTarget(e.target.value as SideJobStatus | '')}
        className="w-full rounded-md border border-input bg-background px-3 py-2 text-sm"
      >
        <option value="">выберите статус</option>
        {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
      </select>
      <Input
        value={reason}
        onChange={e => setReason(e.target.value)}
        placeholder="Причина (опционально)"
      />
      {confirming
        ? (
          <div className="flex items-center gap-2">
            <Button size="sm" variant="destructive" onClick={apply} disabled={busy}>
              Подтвердить
            </Button>
            <Button size="sm" variant="ghost" onClick={() => setConfirming(false)}>Отмена</Button>
          </div>
        )
        : (
          <Button size="sm" variant="outline" onClick={() => setConfirming(true)} disabled={!target}>
            Применить
          </Button>
        )}
    </div>
  )
}


function AuditList({ entries }: { entries: AuditEntry[] }) {
  if (!entries.length) return <p className="text-sm text-muted-foreground">Записей пока нет.</p>
  return (
    <div className="space-y-1 text-xs">
      {entries.map(e => (
        <div key={e.id} className="rounded border bg-card px-3 py-2">
          <p className="font-medium">{e.action}</p>
          <p className="text-muted-foreground">
            {new Date(e.created_at).toLocaleString('ru')} · {e.actor_role ?? '?'} {e.actor_id?.slice(0, 8)}…
          </p>
          {e.before && <pre className="mt-1 text-[11px] text-muted-foreground">{JSON.stringify(e.before)}</pre>}
          {e.after && <pre className="mt-1 text-[11px]">{JSON.stringify(e.after)}</pre>}
        </div>
      ))}
    </div>
  )
}


export default function AdminSideJobDetail() {
  const { id } = useParams<{ id: string }>()
  const [job, setJob] = useState<SideJob | null>(null)
  const [disputes, setDisputes] = useState<SideJobDispute[]>([])
  const [audit, setAudit] = useState<AuditEntry[]>([])
  const [loading, setLoading] = useState(true)

  const reload = useCallback(async () => {
    if (!id) return
    try {
      const [j, d, a] = await Promise.all([
        sideJobApi.get(id),
        sideJobApi.listDisputes(id).catch(() => [] as SideJobDispute[]),
        adminSideJobApi.audit({ job_id: id, limit: 100 }).catch(() => [] as AuditEntry[]),
      ])
      setJob(j); setDisputes(d); setAudit(a)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка загрузки')
    }
    setLoading(false)
  }, [id])

  // react-doctor-disable-next-line react-doctor/no-derived-state -- async/derived server data or DOM measurement, not statically initialisable
  useEffect(() => { reload() }, [reload])

  if (loading || !job || !id) return <p className="p-6 text-sm text-muted-foreground">Загрузка…</p>

  return (
    <div className="max-w-4xl mx-auto p-6 space-y-5">
      <Link to="/admin/side-jobs" className="text-xs text-muted-foreground hover:underline inline-flex items-center gap-1">
        <ArrowLeft className="size-3" />К списку
      </Link>
      <div>
        <div className="flex items-center gap-2 mb-1">
          <h1 className="text-xl font-bold">{job.title}</h1>
          <StatusPill status={job.status} size="md" />
          {job.risk_score >= 50 && (
            <span className="text-xs inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 text-amber-700 px-2 py-0.5">
              <AlertTriangle className="size-3" />risk {job.risk_score}
            </span>
          )}
        </div>
        <p className="text-sm text-muted-foreground">
          Работодатель {job.employer_id.slice(0, 8)}… · студент {job.assigned_student_id?.slice(0, 8) ?? '—'}…
        </p>
      </div>

      <p className="whitespace-pre-wrap text-sm">{job.description}</p>

      <div>
        <h2 className="text-sm font-semibold mb-2">Споры</h2>
        {disputes.length === 0
          ? <p className="text-sm text-muted-foreground">Споров нет.</p>
          : <div className="space-y-2">{disputes.map(d => <DisputeCard key={d.id} dispute={d} onResolved={reload} />)}</div>}
      </div>

      <ForceStatePanel job={job} onChanged={setJob} />

      <div>
        <h2 className="text-sm font-semibold mb-2">Audit log</h2>
        <AuditList entries={audit} />
      </div>
    </div>
  )
}
