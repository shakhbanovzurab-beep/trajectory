import { Wallet } from 'lucide-react'
import { SideJob } from '@/src/lib/sideJobApi'

const RULE_LABEL: Record<string, string> = {
  single_winner: 'Одному победителю',
  split_top_n: 'Разделить между топ-N',
  equal_all_accepted: 'Поровну всем принятым',
}

function formatBudget(job: SideJob): string {
  const total = job.total_budget ?? job.compensation?.amount
  if (total == null || total === '') return 'Не указан'
  const num = typeof total === 'string' ? Number(total) : total
  if (Number.isNaN(num)) return String(total)
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(num) + ' ' + (job.currency || 'RUB')
}

interface Props {
  job: SideJob
}

export default function BudgetCard({ job }: Props) {
  const ruleLabel = RULE_LABEL[job.payment_rule] ?? job.payment_rule
  const winners = job.payment_rule === 'split_top_n' ? `· ${job.winner_count} победителя(ей)` : ''
  return (
    <div className="rounded-lg border bg-card p-4 space-y-2">
      <div className="flex items-center gap-2 text-muted-foreground text-xs uppercase tracking-wide">
        <Wallet className="w-3.5 h-3.5" />Бюджет
      </div>
      <p className="text-lg font-semibold">{formatBudget(job)}</p>
      <p className="text-xs text-muted-foreground">
        {ruleLabel} {winners}
      </p>
      {job.compensation?.note && (
        <p className="text-xs text-muted-foreground italic">{job.compensation.note}</p>
      )}
    </div>
  )
}
