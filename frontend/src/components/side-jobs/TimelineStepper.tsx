import { SideJobStatus } from '@/src/lib/sideJobApi'
import { cn } from '@/src/lib/utils'

interface Step {
  key: string
  label: string
  match: SideJobStatus[]
}

const STEPS: Step[] = [
  { key: 'draft', label: 'Создание', match: ['DRAFT', 'PUBLISHED'] },
  { key: 'matching', label: 'Подбор', match: ['MATCHING'] },
  { key: 'work', label: 'Выполнение', match: ['IN_PROGRESS', 'REVISION'] },
  { key: 'review', label: 'Проверка', match: ['SUBMITTED', 'REVIEW'] },
  { key: 'done', label: 'Закрытие', match: ['ACCEPTED', 'PAID', 'CLOSED', 'RESOLVED'] },
]

const TERMINAL: SideJobStatus[] = ['CANCELLED']
const DISPUTE_STATES: SideJobStatus[] = ['DISPUTED', 'ARBITRATION']

function statusOrder(status: SideJobStatus): number {
  return STEPS.findIndex(s => s.match.includes(status))
}

interface Props {
  status: SideJobStatus
}

export default function TimelineStepper({ status }: Props) {
  const isCancelled = TERMINAL.includes(status)
  const isDispute = DISPUTE_STATES.includes(status)
  const currentIdx = isDispute ? statusOrder('IN_PROGRESS') : statusOrder(status)
  const progress = isCancelled
    ? 100
    : currentIdx < 0
      ? 0
      : currentIdx === STEPS.length - 1
        ? 100  // closing step reached → fill the bar all the way to «Закрытие»
        : ((currentIdx + 0.5) / STEPS.length) * 100

  return (
    <div className="space-y-2">
      <div className="relative h-1 rounded-full bg-muted/60 overflow-hidden">
        <div
          className={cn(
            'absolute inset-y-0 left-0 transition-all',
            isCancelled ? 'bg-rose-400/60 dark:bg-amber-400/60' : isDispute ? 'bg-red-400 dark:bg-amber-400' : 'bg-emerald-500',
          )}
          style={{ width: `${progress}%` }}
        />
      </div>
      <ol className="flex justify-between text-[11px]">
        {STEPS.map((step, i) => {
          const done = currentIdx >= 0 && i < currentIdx
          const active = i === currentIdx && !isCancelled
          return (
            <li
              key={step.key}
              className={cn(
                'flex-1 text-center',
                active && 'font-medium text-foreground',
                done && 'text-foreground/70',
                !active && !done && 'text-muted-foreground',
                i === 0 && 'text-left',
                i === STEPS.length - 1 && 'text-right',
              )}
            >
              {step.label}
            </li>
          )
        })}
      </ol>
      {isDispute && (
        <p className="text-[11px] text-red-700 bg-red-50 dark:text-amber-300 dark:bg-amber-500/10 rounded-md px-2 py-1 inline-flex">
          Открыт спор · {status === 'ARBITRATION' ? 'арбитраж администратора' : 'обсуждение сторон'}
        </p>
      )}
      {isCancelled && (
        <p className="text-[11px] text-rose-700 bg-rose-50 dark:text-amber-300 dark:bg-amber-500/10 rounded-md px-2 py-1 inline-flex">
          Задача отменена
        </p>
      )}
    </div>
  )
}
