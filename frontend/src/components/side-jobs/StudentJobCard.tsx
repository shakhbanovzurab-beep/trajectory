import { Link } from 'react-router-dom'
import { AlertTriangle, Calendar, Trash2, Users } from 'lucide-react'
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

function formatBudget(job: SideJob): string {
  const total = job.total_budget ?? job.compensation?.amount
  if (total == null || total === '') return '—'
  const num = typeof total === 'string' ? Number(total) : total
  if (Number.isNaN(num)) return String(total)
  return new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0 }).format(num) + ' ' + (job.currency || 'RUB')
}

function deadlineLabel(deadline: string | null): { text: string; tone: string } | null {
  if (!deadline) return null
  const d = new Date(deadline)
  const days = Math.ceil((d.getTime() - Date.now()) / 86400000)
  const text = d.toLocaleDateString('ru')
  if (days < 0) return { text: `Просрочен · ${text}`, tone: 'text-rose-700' }
  if (days <= 2) return { text: `Через ${days}д · ${text}`, tone: 'text-amber-700' }
  return { text, tone: 'text-muted-foreground' }
}

export default function StudentJobCard({ job, onArchive }: Props) {
  const deadline = deadlineLabel(job.deadline)
  const canArchive = onArchive && (ARCHIVABLE_STATUSES as readonly string[]).includes(job.status)
  return (
    <div className="relative">
    {canArchive && (
      <button
        type="button"
        onClick={e => { e.preventDefault(); e.stopPropagation(); onArchive!(job.id) }}
        className="absolute top-2 right-2 z-10 p-1.5 rounded text-muted-foreground hover:text-destructive hover:bg-muted/60"
        title="Удалить из списка"
      >
        <Trash2 className="w-3.5 h-3.5" />
      </button>
    )}
    <Link
      to={`/side-jobs/${job.id}`}
      className="block rounded-lg border bg-card p-4 hover:border-primary/40 transition-colors space-y-2"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="font-medium text-sm leading-snug">{job.title}</p>
        <div className="flex items-center gap-1">
          {isOverdue(job) && (
            <span className="inline-flex items-center gap-0.5 rounded-full border border-red-500/40 bg-red-500/10 text-red-500 px-2 py-0.5 text-[11px] font-medium">
              <AlertTriangle className="w-3 h-3" />Просрочено
            </span>
          )}
          <StatusPill status={job.status} />
        </div>
      </div>
      <p className="text-xs text-muted-foreground line-clamp-2">{job.description}</p>
      <div className="flex flex-wrap items-center gap-1.5">
        <TemplateBadge template={job.template} />
        <ModeBadge mode={job.mode} />
        {job.assignment_kind === 'group' && (
          <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
            <Users className="w-3 h-3" />Группа
          </span>
        )}
      </div>
      <div className="flex items-center justify-between text-xs">
        <span className="font-medium">{formatBudget(job)}</span>
        {deadline && (
          <span className={`flex items-center gap-1 ${deadline.tone}`}>
            <Calendar className="w-3 h-3" />{deadline.text}
          </span>
        )}
      </div>
    </Link>
    </div>
  )
}
