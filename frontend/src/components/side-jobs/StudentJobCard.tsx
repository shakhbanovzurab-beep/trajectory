import { Link } from 'react-router-dom'
import { Calendar, Users } from 'lucide-react'
import { SideJob } from '@/src/lib/sideJobApi'
import StatusPill from './StatusPill'
import TemplateBadge from './TemplateBadge'
import ModeBadge from './ModeBadge'

interface Props {
  job: SideJob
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

export default function StudentJobCard({ job }: Props) {
  const deadline = deadlineLabel(job.deadline)
  return (
    <Link
      to={`/side-jobs/${job.id}`}
      className="block rounded-lg border bg-card p-4 hover:border-primary/40 transition-colors space-y-2"
    >
      <div className="flex items-start justify-between gap-2">
        <p className="font-medium text-sm leading-snug">{job.title}</p>
        <StatusPill status={job.status} />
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
  )
}
