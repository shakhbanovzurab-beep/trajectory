import { Link } from 'react-router-dom'
import { AlertTriangle, Trash2, Users } from 'lucide-react'
import { SideJob } from '@/src/lib/sideJobApi'
import { ARCHIVABLE_STATUSES } from '@/src/lib/sideJobArchive'
import { isOverdue } from '@/src/lib/sideJobOverdue'
import StatusPill from './StatusPill'
import TemplateBadge from './TemplateBadge'
import ModeBadge from './ModeBadge'

interface Props {
  job: SideJob
  onArchive?: (id: string) => void
}

function formatBudget(job: SideJob): string | null {
  const total = job.total_budget ?? job.compensation?.amount
  if (total == null || total === '') return null
  const num = typeof total === 'string' ? Number(total) : total
  if (Number.isNaN(num)) return String(total)
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(num)
    + ' ' + (job.currency || 'RUB')
}

function deadlineLabel(deadline: string | null): { text: string; tone: string } | null {
  if (!deadline) return null
  const d = new Date(deadline)
  const days = Math.ceil((d.getTime() - Date.now()) / 86400000)
  const text = d.toLocaleDateString('ru', { day: 'numeric', month: 'short' })
  if (days < 0) return { text: `Просрочен · ${text}`, tone: 'text-rose-600' }
  if (days <= 2) return { text: `${days}д · ${text}`, tone: 'text-amber-600' }
  return { text, tone: 'text-muted-foreground' }
}

export default function StudentJobCard({ job, onArchive }: Props) {
  const deadline = deadlineLabel(job.deadline)
  const canArchive = onArchive && (ARCHIVABLE_STATUSES as readonly string[]).includes(job.status)
  const budget = formatBudget(job)
  return (
    <div className="group relative">
      {canArchive && (
        <button
          type="button"
          onClick={e => { e.preventDefault(); e.stopPropagation(); onArchive!(job.id) }}
          className="absolute top-3 right-3 z-10 p-1.5 rounded-md text-muted-foreground/60 hover:text-rose-600 hover:bg-rose-50 opacity-0 group-hover:opacity-100 focus:opacity-100 transition-opacity"
          title="Скрыть из списка"
        >
          <Trash2 className="w-3.5 h-3.5" />
        </button>
      )}
      <Link
        to={`/side-jobs/${job.id}`}
        className="block rounded-2xl px-4 py-3.5 bg-card hover:bg-muted/40 transition-colors"
      >
        <div className="flex items-start justify-between gap-3 mb-1.5">
          <p className="font-medium text-[15px] leading-snug truncate flex-1">{job.title}</p>
          {budget && (
            <span className="text-sm font-medium tabular-nums shrink-0">{budget}</span>
          )}
        </div>
        <p className="text-xs text-muted-foreground line-clamp-2 mb-2.5">{job.description}</p>
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-[11px]">
          <StatusPill status={job.status} />
          <TemplateBadge template={job.template} />
          <ModeBadge mode={job.mode} />
          {job.assignment_kind === 'group' && (
            <span className="inline-flex items-center gap-1 text-muted-foreground">
              <Users className="w-3 h-3" />Группа
            </span>
          )}
          {deadline && (
            <span className={`ml-auto ${deadline.tone}`}>{deadline.text}</span>
          )}
          {isOverdue(job) && (
            <span className="inline-flex items-center gap-0.5 text-rose-600 font-medium">
              <AlertTriangle className="w-3 h-3" />Просрочено
            </span>
          )}
        </div>
      </Link>
    </div>
  )
}
