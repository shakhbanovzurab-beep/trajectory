import { Play, RotateCcw, Loader2 } from 'lucide-react'
import { Button } from '@/src/components/ui/button'
import HintButton from './HintButton'

interface Props {
  hint?: string | null
  hintWidth?: number
  onReset?: () => void
  onRun: () => void
  onSubmit?: () => void
  running?: boolean
  submitting?: boolean
  runDisabled?: boolean
  submitDisabled?: boolean
  submitLabel?: string
}

export default function RunBar({
  hint, hintWidth, onReset, onRun, onSubmit,
  running, submitting, runDisabled, submitDisabled,
  submitLabel = 'Проверить',
}: Props) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-2
      border-t border-border bg-muted/40 rounded-b-xl -mt-px">
      <HintButton hint={hint} width={hintWidth} />
      <div className="flex items-center gap-2 ml-auto">
        {onReset && (
          <Button
            variant="ghost" size="sm"
            onClick={onReset}
            title="Сбросить к стартовому коду"
          >
            <RotateCcw className="w-4 h-4" />
          </Button>
        )}
        <Button
          variant="ghost" size="icon"
          onClick={onRun}
          disabled={running || runDisabled}
          title="Запустить код"
          className="h-8 w-8"
        >
          {running
            ? <Loader2 className="w-4 h-4 animate-spin" />
            : <Play className="w-4 h-4" />}
        </Button>
        {onSubmit && (
          <Button
            size="sm"
            onClick={onSubmit}
            disabled={submitting || submitDisabled}
          >
            {submitting && <Loader2 className="w-4 h-4 mr-1.5 animate-spin" />}
            {submitLabel}
          </Button>
        )}
      </div>
    </div>
  )
}
