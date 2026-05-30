import { SideJob } from '@/src/lib/sideJobApi'

const RULE_LABEL: Record<string, string> = {
  single_winner: 'Одному победителю',
  split_top_n: 'Разделить между топ-N',
  equal_all_accepted: 'Поровну всем принятым',
}

const budgetFmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 })

function formatBudget(job: SideJob): string {
  const total = job.total_budget ?? job.compensation?.amount
  if (total == null || total === '') return 'Не указан'
  const num = typeof total === 'string' ? Number(total) : total
  if (Number.isNaN(num)) return String(total)
  return budgetFmt.format(num)
    + ' ' + (job.currency || 'RUB')
}

interface Props {
  job: SideJob
}

export default function BudgetCard({ job }: Props) {
  const ruleLabel = RULE_LABEL[job.payment_rule] ?? job.payment_rule
  const winners = job.payment_rule === 'split_top_n' ? ` · ${job.winner_count} победителя(ей)` : ''
  return (
    <div className="rounded-2xl bg-muted/40 px-4 py-3 space-y-1">
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground">Бюджет</p>
      <p className="text-xl font-semibold tracking-tight">{formatBudget(job)}</p>
      <p className="text-xs text-muted-foreground">{ruleLabel}{winners}</p>
      {job.compensation?.note && (
        <p className="text-xs text-muted-foreground italic pt-1 border-t border-border/40 mt-1">
          {job.compensation.note}
        </p>
      )}
    </div>
  )
}
