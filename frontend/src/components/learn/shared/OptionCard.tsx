import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Check, Minus, Square, Circle, CircleDot } from 'lucide-react'
import { cn } from '@/src/lib/utils'

export type OptionState =
  | 'idle'
  | 'selected'
  | 'correct-selected'
  | 'wrong-selected'
  | 'correct-missed'
  | 'wrong-unselected'

interface Props {
  kind: 'radio' | 'checkbox'
  state: OptionState
  text: string
  explanation?: string | null
  onToggle?: () => void
  disabled?: boolean
}

function _tone(state: OptionState): string {
  if (state === 'correct-selected' || state === 'correct-missed') {
    return 'border-emerald-500/50 bg-emerald-500/5'
  }
  if (state === 'wrong-selected') return 'border-rose-500/50 bg-rose-500/5'
  if (state === 'selected') return 'border-primary/60 bg-primary/5'
  return 'border-border hover:border-foreground/30'
}

function _indicator(kind: 'radio' | 'checkbox', state: OptionState) {
  const iconClass = 'w-5 h-5 shrink-0'
  if (kind === 'radio') {
    if (state === 'correct-selected' || state === 'correct-missed') {
      return (
        <span className={cn(iconClass,
          'rounded-full bg-emerald-500 text-white flex items-center justify-center')}>
          <Check className="w-3 h-3" />
        </span>
      )
    }
    if (state === 'wrong-selected') {
      return (
        <span className={cn(iconClass,
          'rounded-full border-2 border-rose-500 flex items-center justify-center')}>
          <span className="w-2.5 h-2.5 rounded-full bg-rose-500" />
        </span>
      )
    }
    if (state === 'selected') {
      return <CircleDot className={cn(iconClass, 'text-primary')} />
    }
    return <Circle className={cn(iconClass, 'text-muted-foreground')} />
  }
  if (state === 'correct-selected') {
    return (
      <span className={cn(iconClass,
        'rounded bg-emerald-500 text-white flex items-center justify-center')}>
        <Check className="w-3.5 h-3.5" />
      </span>
    )
  }
  if (state === 'correct-missed') {
    return (
      <span className={cn(iconClass,
        'rounded border-2 border-emerald-500 flex items-center justify-center')}>
        <Minus className="w-3.5 h-3.5 text-emerald-500" />
      </span>
    )
  }
  if (state === 'wrong-selected') {
    return (
      <span className={cn(iconClass,
        'rounded border-2 border-rose-500 flex items-center justify-center text-rose-500')}>
        <Check className="w-3.5 h-3.5" />
      </span>
    )
  }
  if (state === 'selected') {
    return (
      <span className={cn(iconClass,
        'rounded bg-primary text-primary-foreground flex items-center justify-center')}>
        <Check className="w-3.5 h-3.5" />
      </span>
    )
  }
  return <Square className={cn(iconClass, 'text-muted-foreground')} />
}

function _explanationTone(state: OptionState): string {
  if (state === 'correct-selected' || state === 'correct-missed') {
    return 'text-emerald-700 dark:text-emerald-300'
  }
  if (state === 'wrong-selected') return 'text-rose-700 dark:text-rose-300'
  return 'text-muted-foreground'
}

export default function OptionCard({
  kind, state, text, explanation, onToggle, disabled,
}: Props) {
  const interactive = onToggle && !disabled
  const showExplanation = explanation &&
    state !== 'idle' && state !== 'selected' && state !== 'wrong-unselected'
  if (!interactive) {
    return (
      <OptionBody
        kind={kind} state={state} text={text} explanation={explanation}
        showExplanation={!!showExplanation}
        className={cn('cursor-default', _tone(state))}
      />
    )
  }
  return (
    <div
      className={cn(
        'rounded-xl border-2 px-4 py-3 transition-colors cursor-pointer',
        _tone(state),
      )}
      role="button"
      tabIndex={0}
      onClick={onToggle}
      onKeyDown={(e) => {
        if (e.key === ' ' || e.key === 'Enter') {
          e.preventDefault()
          onToggle()
        }
      }}
    >
      <OptionBody
        kind={kind} state={state} text={text} explanation={explanation}
        showExplanation={!!showExplanation}
      />
    </div>
  )
}

function OptionBody({
  kind, state, text, explanation, showExplanation, className,
}: {
  kind: 'radio' | 'checkbox'
  state: OptionState
  text: string
  explanation?: string | null
  showExplanation: boolean
  className?: string
}) {
  const inner = (
    <div className="flex items-start gap-3">
      {_indicator(kind, state)}
      <div className="flex-1 min-w-0 pt-0.5">
        <div className="prose prose-sm dark:prose-invert max-w-none
          prose-p:my-0 prose-p:leading-snug prose-p:text-[15px]
          prose-code:text-sky-600 dark:prose-code:text-sky-400
          prose-code:bg-muted prose-code:px-1 prose-code:rounded
          prose-code:before:content-[''] prose-code:after:content-['']">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{text}</ReactMarkdown>
        </div>
        {showExplanation && explanation && (
          <div className={cn(
            'mt-2 text-sm leading-snug',
            _explanationTone(state),
          )}>
            <ReactMarkdown remarkPlugins={[remarkGfm]}>
              {explanation}
            </ReactMarkdown>
          </div>
        )}
      </div>
    </div>
  )
  if (!className) return inner
  return (
    <div className={cn('rounded-xl border-2 px-4 py-3', className)}>
      {inner}
    </div>
  )
}
