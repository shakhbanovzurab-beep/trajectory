import { Check, Clock } from 'lucide-react'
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
  { key: 'done', label: 'Оплата и закрытие', match: ['ACCEPTED', 'PAID', 'CLOSED', 'RESOLVED'] },
]

const TERMINAL: SideJobStatus[] = ['CANCELLED']
const DISPUTE_STATES: SideJobStatus[] = ['DISPUTED', 'ARBITRATION']


function statusOrder(status: SideJobStatus): number {
  return STEPS.findIndex(s => s.match.includes(status))
}


function isStepDone(idx: number, currentIdx: number): boolean {
  if (currentIdx < 0) return false
  return idx < currentIdx
}


interface Props {
  status: SideJobStatus
}

export default function TimelineStepper({ status }: Props) {
  const isCancelled = TERMINAL.includes(status)
  const isDispute = DISPUTE_STATES.includes(status)
  const currentIdx = isDispute ? statusOrder('IN_PROGRESS') : statusOrder(status)

  return (
    <div className="space-y-2">
      <ol className="flex flex-wrap gap-y-3 items-center text-xs">
        {STEPS.map((step, i) => {
          const done = isStepDone(i, currentIdx)
          const active = i === currentIdx && !isCancelled
          return (
            <li key={step.key} className="flex items-center">
              <span
                className={cn(
                  'flex items-center justify-center w-6 h-6 rounded-full text-[10px] font-medium border',
                  done && 'bg-emerald-500 text-white border-emerald-500',
                  active && 'bg-primary text-primary-foreground border-primary',
                  !done && !active && 'bg-muted text-muted-foreground border-border',
                )}
              >
                {done ? <Check className="w-3 h-3" /> : active ? <Clock className="w-3 h-3" /> : i + 1}
              </span>
              <span
                className={cn(
                  'ml-1.5 mr-3',
                  active ? 'text-foreground font-medium' : 'text-muted-foreground',
                )}
              >
                {step.label}
              </span>
              {i < STEPS.length - 1 && (
                <span
                  className={cn('h-px w-6 mr-3', done ? 'bg-emerald-500' : 'bg-border')}
                />
              )}
            </li>
          )
        })}
      </ol>
      {isDispute && (
        <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-md px-2 py-1">
          Открыт спор · {status === 'ARBITRATION' ? 'на арбитраже у администратора' : 'обсуждение с участниками'}
        </p>
      )}
      {isCancelled && (
        <p className="text-xs text-rose-700 bg-rose-50 border border-rose-200 rounded-md px-2 py-1">
          Задача отменена
        </p>
      )}
    </div>
  )
}
