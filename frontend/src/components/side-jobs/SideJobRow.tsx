import { Link } from 'react-router-dom'
import { AlertTriangle, Pencil, SendHorizonal, Trash2, Users } from 'lucide-react'
import { SideJob } from '@/src/lib/sideJobApi'
import { isOverdue } from '@/src/lib/sideJobOverdue'
import StatusPill, { STATUS_LABELS } from './StatusPill'
import TemplateBadge from './TemplateBadge'
import ModeBadge from './ModeBadge'

export { STATUS_LABELS }

interface Props {
  job: SideJob
  checked: boolean
  onCheck: (id: string, v: boolean) => void
  onDelete: (id: string) => void
  onPublish: (id: string) => void
}

function formatDeadline(deadline: string | null): string | null {
  if (!deadline) return null
  return new Date(deadline).toLocaleDateString('ru')
}

export default function SideJobRow({ job, checked, onCheck, onDelete, onPublish }: Props) {
  const deadline = formatDeadline(job.deadline)
  return (
    <div className="border rounded-lg p-4 flex items-start gap-3 hover:border-primary/40 transition-colors">
      <input
        type="checkbox"
        checked={checked}
        onChange={e => onCheck(job.id, e.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer"
      />
      <Link to={`/employer/side-jobs/${job.id}`} className="flex-1 min-w-0 space-y-1.5">
        <div className="flex items-start justify-between gap-2">
          <p className="font-medium text-sm truncate">{job.title}</p>
          <div className="flex items-center gap-1 shrink-0">
            {isOverdue(job) && (
              <span className="inline-flex items-center gap-0.5 rounded-full border border-red-500/40 bg-red-500/10 text-red-500 px-2 py-0.5 text-[11px] font-medium">
                <AlertTriangle className="w-3 h-3" />Просрочено
              </span>
            )}
            <StatusPill status={job.status} />
          </div>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <TemplateBadge template={job.template} />
          <ModeBadge mode={job.mode} />
          {job.assignment_kind === 'group' && (
            <span className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground">
              <Users className="w-3 h-3" />Группа
            </span>
          )}
          {deadline && (
            <span className="text-[11px] text-muted-foreground">До {deadline}</span>
          )}
        </div>
      </Link>
      <div className="flex items-center gap-1 shrink-0">
        {job.status === 'DRAFT' && (
          <>
            <Link
              to={`/employer/side-jobs/${job.id}/edit`}
              className="p-1.5 rounded hover:bg-muted text-muted-foreground hover:text-foreground"
              title="Редактировать"
            >
              <Pencil className="w-4 h-4" />
            </Link>
            <button
              type="button"
              onClick={() => onPublish(job.id)}
              className="p-1.5 rounded hover:bg-muted text-muted-foreground hover:text-blue-600"
              title="Опубликовать"
            >
              <SendHorizonal className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => onDelete(job.id)}
              className="p-1.5 rounded hover:bg-muted text-muted-foreground hover:text-destructive"
              title="Удалить"
            >
              <Trash2 className="w-4 h-4" />
            </button>
          </>
        )}
      </div>
    </div>
  )
}
