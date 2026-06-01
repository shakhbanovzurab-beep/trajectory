import { Link } from 'react-router-dom'
import { AlertTriangle, Calendar, Trash2, Users } from 'lucide-react'
import { SideJob } from '@/src/lib/sideJobApi'
import { ARCHIVABLE_STATUSES } from '@/src/lib/sideJobArchive'
import { isOverdue } from '@/src/lib/sideJobOverdue'
import StatusPill from './StatusPill'
import TemplateBadge from './TemplateBadge'

interface Props {
  job: SideJob
  onArchive?: (id: string) => void
  unread?: number
}

const budgetFmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 })

function formatBudget(job: SideJob): string | null {
  const total = job.total_budget ?? job.compensation?.amount
  if (total == null || total === '') return null
  const num = typeof total === 'string' ? Number(total) : total
  if (Number.isNaN(num)) return String(total)
  return budgetFmt.format(num) + ' ₽'
}

function deadlineLabel(deadline: string | null): { text: string; tone: string } | null {
  if (!deadline) return null
  const d = new Date(deadline)
  const days = Math.ceil((d.getTime() - Date.now()) / 86400000)
  const text = d.toLocaleDateString('ru', { day: 'numeric', month: 'short' })
  if (days < 0) return { text: `Просрочен · ${text}`, tone: 'text-rose-600 dark:text-amber-400' }
  if (days === 0) return { text: `Сегодня`, tone: 'text-amber-600 dark:text-amber-400' }
  if (days <= 2) return { text: `Через ${days}д · ${text}`, tone: 'text-amber-600 dark:text-amber-400' }
  return { text, tone: 'text-muted-foreground' }
}

export default function StudentJobCard({ job, onArchive, unread = 0 }: Props) {
  const deadline = deadlineLabel(job.deadline)
  const canArchive = onArchive && (ARCHIVABLE_STATUSES as readonly string[]).includes(job.status)
  const budget = formatBudget(job)
  const overdue = isOverdue(job)
  return (
    <div className="group relative h-full">
      {unread > 0 && (
        <span
          className="absolute -top-1.5 -left-1.5 z-10 flex min-w-[20px] h-5 items-center justify-center rounded-full bg-red-500 dark:bg-yellow-500 px-1.5 text-[11px] font-semibold text-white dark:text-black shadow"
          title={`${unread} новых уведомлений`}
        >
          {unread > 99 ? '99+' : unread}
        </span>
      )}
      {canArchive && (
        <button
          type="button"
          onClick={e => { e.preventDefault(); e.stopPropagation(); onArchive!(job.id) }}
          className="absolute top-3 right-3 z-10 p-1.5 rounded-md text-muted-foreground hover:text-rose-600 hover:bg-rose-50 dark:hover:text-amber-300 dark:hover:bg-amber-500/15 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
          title="Удалить из списка"
        >
          <Trash2 className="size-3.5" />
        </button>
      )}
      <Link
        to={`/side-jobs/${job.id}`}
        className="flex flex-col h-full rounded-2xl border border-border/70 bg-card p-5 hover:border-border hover:shadow-[0_1px_2px_rgba(0,0,0,0.04)] transition-all"
      >
        <div className="flex items-center justify-between gap-3 mb-2">
          <StatusPill status={job.status} />
          {overdue && (
            <span className="inline-flex items-center gap-1 text-[11px] font-medium text-rose-600 dark:text-amber-400">
              <AlertTriangle className="size-3" />Просрочено
            </span>
          )}
        </div>
        <h3 className="font-semibold text-[15px] leading-snug text-foreground line-clamp-2 mb-1.5">
          {job.title}
        </h3>
        <p className="text-[13px] text-muted-foreground leading-relaxed line-clamp-2 mb-4">{job.description}</p>

        <div className="mt-auto flex items-end justify-between gap-3">
          <div className="space-y-1.5 min-w-0">
            <div className="flex items-center gap-1.5 flex-wrap">
              <TemplateBadge template={job.template} />
              {job.assignment_kind === 'group' && (
                <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground px-2 py-0.5 rounded-md bg-muted">
                  <Users className="size-3" />Группа
                </span>
              )}
            </div>
            {deadline && (
              <span className={`inline-flex items-center gap-1 text-[12px] ${deadline.tone}`}>
                <Calendar className="size-3" />{deadline.text}
              </span>
            )}
          </div>
          {budget && (
            <span className="text-[16px] font-semibold text-foreground tabular-nums shrink-0">{budget}</span>
          )}
        </div>
      </Link>
    </div>
  )
}
