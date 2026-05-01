import { Link } from 'react-router-dom'
import { Pencil, Trash2, SendHorizonal } from 'lucide-react'
import { SideJob } from '@/src/lib/sideJobApi'

export const STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Черновик', PUBLISHED: 'Опубликована', ASSIGNED: 'Назначена',
  IN_PROGRESS: 'В работе', IN_REVIEW: 'На проверке', ON_HOLD: 'Пауза',
  ACCEPTED: 'Принята', CLOSED: 'Завершена', CANCELLED: 'Отменена',
  DECLINED: 'Отклонена', DISPUTED: 'Спор', ESCALATED: 'Эскалация',
}

const STATUS_COLOR: Record<string, string> = {
  DRAFT: 'text-muted-foreground', PUBLISHED: 'text-blue-600',
  ASSIGNED: 'text-yellow-600', IN_PROGRESS: 'text-primary',
  ACCEPTED: 'text-green-600', CLOSED: 'text-green-700',
  CANCELLED: 'text-destructive',
}

interface Props {
  job: SideJob
  checked: boolean
  onCheck: (id: string, v: boolean) => void
  onDelete: (id: string) => void
  onPublish: (id: string) => void
}

export default function SideJobRow({ job, checked, onCheck, onDelete, onPublish }: Props) {
  return (
    <div className="border rounded-lg p-4 flex items-start gap-3 hover:border-primary/40 transition-colors">
      <input
        type="checkbox"
        checked={checked}
        onChange={e => onCheck(job.id, e.target.checked)}
        className="mt-0.5 h-4 w-4 shrink-0 cursor-pointer"
      />
      <Link to={`/employer/side-jobs/${job.id}`} className="flex-1 min-w-0">
        <div className="flex items-start justify-between gap-2">
          <p className="font-medium text-sm truncate">{job.title}</p>
          <span className={`text-xs font-medium shrink-0 ${STATUS_COLOR[job.status] ?? 'text-muted-foreground'}`}>
            {STATUS_LABELS[job.status] ?? job.status}
          </span>
        </div>
        {job.deadline && (
          <p className="text-xs text-muted-foreground mt-0.5">
            Дедлайн: {new Date(job.deadline).toLocaleDateString('ru')}
          </p>
        )}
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
