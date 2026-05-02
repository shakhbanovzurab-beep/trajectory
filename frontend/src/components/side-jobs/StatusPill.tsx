import { SideJobStatus } from '@/src/lib/sideJobApi'
import { cn } from '@/src/lib/utils'

export const STATUS_LABELS: Record<SideJobStatus, string> = {
  DRAFT: 'Черновик',
  PUBLISHED: 'Опубликована',
  MATCHING: 'Подбор исполнителя',
  IN_PROGRESS: 'В работе',
  SUBMITTED: 'Сдана',
  REVIEW: 'На проверке',
  REVISION: 'На доработке',
  ACCEPTED: 'Принята',
  PAID: 'Оплачено',
  CLOSED: 'Завершена',
  CANCELLED: 'Отменена',
  DISPUTED: 'Спор',
  ARBITRATION: 'Арбитраж',
  RESOLVED: 'Разрешено',
}

const STATUS_TONE: Record<SideJobStatus, string> = {
  DRAFT: 'bg-muted text-muted-foreground',
  PUBLISHED: 'bg-blue-50 text-blue-700 border-blue-200',
  MATCHING: 'bg-blue-50 text-blue-700 border-blue-200',
  IN_PROGRESS: 'bg-amber-50 text-amber-700 border-amber-200',
  SUBMITTED: 'bg-violet-50 text-violet-700 border-violet-200',
  REVIEW: 'bg-violet-50 text-violet-700 border-violet-200',
  REVISION: 'bg-orange-50 text-orange-700 border-orange-200',
  ACCEPTED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PAID: 'bg-emerald-50 text-emerald-800 border-emerald-200',
  CLOSED: 'bg-emerald-100 text-emerald-900 border-emerald-300',
  CANCELLED: 'bg-rose-50 text-rose-700 border-rose-200',
  DISPUTED: 'bg-red-50 text-red-700 border-red-200',
  ARBITRATION: 'bg-red-100 text-red-800 border-red-300',
  RESOLVED: 'bg-teal-50 text-teal-700 border-teal-200',
}

interface Props {
  status: SideJobStatus
  size?: 'sm' | 'md'
  className?: string
}

export default function StatusPill({ status, size = 'sm', className }: Props) {
  return (
    <span
      className={cn(
        'inline-flex items-center rounded-full border font-medium whitespace-nowrap',
        STATUS_TONE[status] ?? STATUS_TONE.DRAFT,
        size === 'sm' ? 'px-2 py-0.5 text-[11px]' : 'px-2.5 py-1 text-xs',
        className,
      )}
    >
      {STATUS_LABELS[status] ?? status}
    </span>
  )
}
