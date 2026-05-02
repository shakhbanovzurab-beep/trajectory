import { useEffect, useState, useCallback } from 'react'
import { ArrowDownCircle, ArrowUpCircle, ShieldCheck, Wallet } from 'lucide-react'
import { sideJobApi, SideJob } from '@/src/lib/sideJobApi'

interface EscrowItem {
  id: number
  side_job_id: string
  op_type: 'hold' | 'capture' | 'refund' | 'payout'
  amount: string
  currency: string
  from_user_id: string | null
  to_user_id: string | null
  status: 'pending' | 'succeeded' | 'failed'
  t_bank_payment_id: string | null
  created_at: string
}

const OP_LABEL: Record<EscrowItem['op_type'], string> = {
  hold: 'Холд', capture: 'Выплата', refund: 'Возврат', payout: 'Вывод',
}

const STATUS_TONE: Record<EscrowItem['status'], string> = {
  pending: 'text-amber-600 bg-amber-50 border-amber-200',
  succeeded: 'text-emerald-700 bg-emerald-50 border-emerald-200',
  failed: 'text-red-700 bg-red-50 border-red-200',
}

const STATUS_LABEL: Record<EscrowItem['status'], string> = {
  pending: 'ожидает', succeeded: 'успешно', failed: 'ошибка',
}


function TxnRow({ txn }: { txn: EscrowItem }) {
  const Icon = txn.op_type === 'hold' ? ShieldCheck : (txn.op_type === 'refund' ? ArrowDownCircle : ArrowUpCircle)
  return (
    <div className="flex items-center gap-2 rounded border bg-card px-3 py-2 text-sm">
      <Icon className="w-4 h-4 text-muted-foreground shrink-0" />
      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <span className="font-medium">{OP_LABEL[txn.op_type]}</span>
          <span className={`text-[11px] rounded-full border px-1.5 py-0.5 ${STATUS_TONE[txn.status]}`}>
            {STATUS_LABEL[txn.status]}
          </span>
        </div>
        <p className="text-xs text-muted-foreground">
          {txn.amount} {txn.currency} · {new Date(txn.created_at).toLocaleString('ru')}
        </p>
      </div>
    </div>
  )
}


function BudgetBanner({ amount, currency }: { amount: string; currency: string }) {
  return (
    <p className="pt-2 border-t text-xs text-muted-foreground">
      Холд бюджета {amount} {currency} создаётся бэкендом при публикации задачи и
      разблокируется при capture/refund по решению работодателя или администратора.
    </p>
  )
}


interface Props {
  job: SideJob
  isEmployer: boolean
}


export default function EscrowPanel({ job, isEmployer }: Props) {
  const [txns, setTxns] = useState<EscrowItem[]>([])
  const [loading, setLoading] = useState(true)

  const reload = useCallback(async () => {
    try {
      const items = await sideJobApi.jobTransactions(job.id)
      setTxns(items as unknown as EscrowItem[])
    } catch { /* ignore */ }
    setLoading(false)
  }, [job.id])

  useEffect(() => { reload() }, [reload])

  if (loading) return <p className="text-sm text-muted-foreground">Загрузка escrow…</p>

  return (
    <div className="rounded-lg border bg-card p-4 space-y-2">
      <div className="flex items-center gap-2 text-muted-foreground text-xs uppercase tracking-wide">
        <Wallet className="w-3.5 h-3.5" />Escrow
      </div>
      {txns.length === 0
        ? <p className="text-xs text-muted-foreground">Транзакций пока нет.</p>
        : <div className="space-y-1">{txns.map(t => <TxnRow key={t.id} txn={t} />)}</div>}
      {isEmployer && job.total_budget && (
        <BudgetBanner amount={job.total_budget} currency={job.currency} />
      )}
    </div>
  )
}
