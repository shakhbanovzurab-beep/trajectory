import { Link } from 'react-router-dom'
import { AlertTriangle, Pencil, SendHorizonal, Trash2, Users } from 'lucide-react'
import { SideJob } from '@/src/lib/sideJobApi'
import { isOverdue } from '@/src/lib/sideJobOverdue'
import StatusPill from './StatusPill'
import { STATUS_LABELS } from './StatusPill.labels'
import TemplateBadge from './TemplateBadge'
import ModeBadge from './ModeBadge'

export { STATUS_LABELS }

interface Props {
  job: SideJob
  checked: boolean
  onCheck: (id: string, v: boolean) => void
  onDelete: (id: string) => void
  onPublish: (id: string) => void
  unread?: number
}

function formatDeadline(deadline: string | null): string | null {
  if (!deadline) return null
  return new Date(deadline).toLocaleDateString('ru', { day: 'numeric', month: 'short' })
}

const budgetFmt = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 })

function formatBudget(job: SideJob): string | null {
  const total = job.total_budget ?? job.compensation?.amount
  if (total == null || total === '') return null
  const num = typeof total === 'string' ? Number(total) : total
  if (Number.isNaN(num)) return String(total)
  return budgetFmt.format(num)
    + ' ' + (job.currency || 'RUB')
}

export default function SideJobRow({ job, checked, onCheck, onDelete, onPublish, unread = 0 }: Props) {
  const deadline = formatDeadline(job.deadline)
  const budget = formatBudget(job)
  return (
    <div className="group relative flex items-start gap-3 p-3 rounded-2xl hover:bg-muted/40 transition-colors">
      {unread > 0 && (
        <span
          className="absolute top-2 left-1 z-10 flex min-w-[18px] h-[18px] items-center justify-center rounded-full bg-red-500 dark:bg-yellow-500 px-1 text-[10px] font-semibold text-white dark:text-black"
          title={`${unread} новых уведомлений`}
        >
          {unread > 99 ? '99+' : unread}
        </span>
      )}
      <input
        type="checkbox"
        checked={checked}
        onChange={e => onCheck(job.id, e.target.checked)}
        className="mt-1 size-4 shrink-0 cursor-pointer accent-foreground opacity-0 group-hover:opacity-100 focus:opacity-100 checked:opacity-100 transition-opacity"
        aria-label="Выбрать"
      />
      <Link to={`/employer/side-jobs/${job.id}`} className="flex-1 min-w-0 space-y-1.5">
        <div className="flex items-start justify-between gap-3">
          <p className="font-medium text-[15px] leading-snug truncate">{job.title}</p>
          {budget && (
            <span className="text-sm font-medium tabular-nums shrink-0">{budget}</span>
          )}
        </div>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px]">
          <StatusPill status={job.status} />
          <TemplateBadge template={job.template} />
          <ModeBadge mode={job.mode} />
          {job.assignment_kind === 'group' && (
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <Users className="size-3" />Группа
            </span>
          )}
          {deadline && (
            <span className="text-muted-foreground">До {deadline}</span>
          )}
          {isOverdue(job) && (
            <span className="inline-flex items-center gap-0.5 text-rose-600 dark:text-amber-400 font-medium">
              <AlertTriangle className="size-3" />Просрочено
            </span>
          )}
        </div>
      </Link>
      <div className="flex items-center gap-0.5 shrink-0 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition-opacity">
        {job.status === 'DRAFT' && (
          <>
            <Link
              to={`/employer/side-jobs/${job.id}/edit`}
              className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-foreground"
              title="Редактировать"
            >
              <Pencil className="size-3.5" />
            </Link>
            <button
              type="button"
              onClick={() => onPublish(job.id)}
              className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-sky-600"
              title="Опубликовать"
            >
              <SendHorizonal className="size-3.5" />
            </button>
            <button
              type="button"
              onClick={() => onDelete(job.id)}
              className="p-1.5 rounded-md hover:bg-muted text-muted-foreground hover:text-rose-600 dark:hover:text-amber-400"
              title="Удалить"
            >
              <Trash2 className="size-3.5" />
            </button>
          </>
        )}
      </div>
    </div>
  )
}
