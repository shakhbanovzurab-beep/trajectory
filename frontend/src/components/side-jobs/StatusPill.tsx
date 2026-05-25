import { SideJobStatus } from '@/src/lib/sideJobApi'
import { cn } from '@/src/lib/utils'

export const STATUS_LABELS: Record<SideJobStatus, string> = {
  DRAFT: 'Черновик',
  PUBLISHED: 'Опубликована',
  MATCHING: 'Подбор',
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

const STATUS_DOT: Record<SideJobStatus, string> = {
  DRAFT: 'bg-slate-400',
  PUBLISHED: 'bg-sky-500',
  MATCHING: 'bg-sky-500',
  IN_PROGRESS: 'bg-amber-500',
  SUBMITTED: 'bg-violet-500',
  REVIEW: 'bg-violet-500',
  REVISION: 'bg-orange-500',
  ACCEPTED: 'bg-emerald-500',
  PAID: 'bg-emerald-500',
  CLOSED: 'bg-emerald-600',
  CANCELLED: 'bg-rose-500 dark:bg-amber-500',
  DISPUTED: 'bg-red-500 dark:bg-amber-500',
  ARBITRATION: 'bg-red-600 dark:bg-amber-600',
  RESOLVED: 'bg-teal-500',
}

interface Props {
  status: SideJobStatus
  size?: 'sm' | 'md'
  className?: string
}

export default function StatusPill({ status, size = 'sm', className }: Props) {
  const dotClass = STATUS_DOT[status] ?? STATUS_DOT.DRAFT
  const label = STATUS_LABELS[status] ?? status
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1.5 font-medium text-foreground/80 whitespace-nowrap',
        size === 'sm' ? 'text-[11px]' : 'text-xs',
        className,
      )}
    >
      <span className={cn('rounded-full', dotClass, size === 'sm' ? 'w-1.5 h-1.5' : 'w-2 h-2')} />
      {label}
    </span>
  )
}
