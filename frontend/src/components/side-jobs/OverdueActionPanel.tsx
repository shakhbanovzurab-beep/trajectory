import { useReducer } from 'react'
import { Check, RotateCcw, X, AlertTriangle } from 'lucide-react'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { sideJobApi, SideJob } from '@/src/lib/sideJobApi'
import { toast } from 'sonner'

interface Props {
  job: SideJob
  onUpdated: (job: SideJob) => void
}

interface State {
  busy: boolean
  showCustom: boolean
  customPct: number
  showRevision: boolean
  revisionNote: string
}

type Action =
  | { type: 'busy'; busy: boolean }
  | { type: 'toggleCustom' }
  | { type: 'customPct'; pct: number }
  | { type: 'toggleRevision' }
  | { type: 'revisionNote'; note: string }
  | { type: 'closeRevision' }

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'busy': return { ...s, busy: a.busy }
    case 'toggleCustom': return { ...s, showCustom: !s.showCustom }
    case 'customPct': return { ...s, customPct: a.pct }
    case 'toggleRevision': return { ...s, showRevision: !s.showRevision }
    case 'revisionNote': return { ...s, revisionNote: a.note }
    case 'closeRevision': return { ...s, showRevision: false, revisionNote: '' }
    default: return s
  }
}

function daysLate(job: SideJob): number {
  const ref = job.overdue_at ?? job.deadline
  if (!ref) return 0
  const ms = Date.now() - new Date(ref).getTime()
  if (ms <= 0) return 0
  return Math.max(1, Math.ceil(ms / 86_400_000))
}

function plural(n: number): string {
  const m = n % 10
  if (n % 100 >= 11 && n % 100 <= 14) return 'дней'
  if (m === 1) return 'день'
  if (m >= 2 && m <= 4) return 'дня'
  return 'дней'
}

function initState(job: SideJob): State {
  return {
    busy: false,
    showCustom: false,
    customPct: Math.round(job.late_fee_pct ?? 0),
    showRevision: false,
    revisionNote: '',
  }
}

export default function OverdueActionPanel({ job, onUpdated }: Props) {
  const [state, dispatch] = useReducer(reducer, job, initState)

  const fire = async (data: Parameters<typeof sideJobApi.overdueAction>[1]) => {
    dispatch({ type: 'busy', busy: true })
    try {
      const updated = await sideJobApi.overdueAction(job.id, data)
      onUpdated(updated)
      toast.success('Решение принято')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка')
    } finally { dispatch({ type: 'busy', busy: false }) }
  }

  const onAccept = (pct?: number) =>
    fire({ action: 'accept_with_compensation', custom_discount_pct: pct ?? null })

  const onRevision = () => {
    if (!state.revisionNote.trim()) return toast.error('Опишите, что доработать')
    fire({ action: 'request_revision', revision_note: state.revisionNote.trim() })
  }

  const onRefuse = () => {
    if (!confirm('Отказаться от работы и вернуть бюджет (без комиссии)?')) return
    fire({ action: 'refuse' })
  }

  const fee = Math.round(job.late_fee_pct ?? 0)
  const late = daysLate(job)

  return (
    <div className="rounded-2xl border border-amber-500/40 bg-amber-500/[0.06] p-4 space-y-3">
      <div className="flex items-start gap-2">
        <AlertTriangle className="size-4 mt-0.5 text-amber-600 shrink-0" />
        <div>
          <p className="text-sm font-semibold text-amber-900">Просрочено на {late} {plural(late)}</p>
          <p className="text-xs text-amber-800/80">
            Расчётная компенсация: <span className="font-semibold">{fee}%</span> от выплаты
          </p>
        </div>
      </div>

      <div className="space-y-1.5">
        <Button
          size="sm" className="w-full bg-amber-600 hover:bg-amber-700 text-white"
          disabled={state.busy}
          onClick={() => onAccept()}
        >
          <Check className="size-3.5 mr-1.5" />
          Принять с компенсацией {fee}%
        </Button>
        {!state.showCustom ? (
          <button
            type="button"
            className="text-[11px] text-amber-800 hover:underline w-full text-center"
            onClick={() => dispatch({ type: 'toggleCustom' })}
          >
            Изменить размер компенсации
          </button>
        ) : (
          <div className="space-y-1.5 rounded-lg border border-amber-200 bg-white/60 p-2">
            <p className="text-[11px] text-amber-900">Своя компенсация, %</p>
            <Input
              type="number" min={0} max={100} value={state.customPct}
              onChange={e => dispatch({ type: 'customPct', pct: Number(e.target.value || 0) })}
            />
            <Button
              size="sm" variant="outline" className="w-full"
              disabled={state.busy}
              onClick={() => onAccept(state.customPct)}
            >
              Принять со скидкой {state.customPct}%
            </Button>
          </div>
        )}

        {!state.showRevision ? (
          <Button
            size="sm" variant="outline" className="w-full"
            disabled={state.busy}
            onClick={() => dispatch({ type: 'toggleRevision' })}
          >
            <RotateCcw className="size-3.5 mr-1.5" />
            Отправить на доработку
          </Button>
        ) : (
          <div className="space-y-1.5 rounded-lg border bg-white/60 p-2">
            <textarea aria-label="Что нужно доработать"
              value={state.revisionNote}
              onChange={e => dispatch({ type: 'revisionNote', note: e.target.value })}
              rows={3}
              placeholder="Что нужно доработать"
              className="w-full rounded-md border border-input bg-background p-2 text-sm"
            />
            <div className="flex gap-1.5">
              <Button size="sm" variant="outline" className="flex-1" onClick={onRevision} disabled={state.busy}>
                Отправить
              </Button>
              <Button size="sm" variant="ghost" onClick={() => dispatch({ type: 'closeRevision' })}>
                Отмена
              </Button>
            </div>
          </div>
        )}

        <Button
          size="sm" variant="ghost" className="w-full text-red-600 hover:text-red-700 dark:text-amber-400 dark:hover:text-amber-300"
          disabled={state.busy}
          onClick={onRefuse}
        >
          <X className="size-3.5 mr-1.5" />
          Отказаться от работы
        </Button>
      </div>
    </div>
  )
}
