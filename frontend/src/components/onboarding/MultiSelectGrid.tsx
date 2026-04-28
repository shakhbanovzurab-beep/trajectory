import { Check } from 'lucide-react'
import { cn } from '@/src/lib/utils'

interface Option {
  slug: string
  label: string
}

interface Props {
  options: readonly Option[]
  selected: string[]
  onToggle: (slug: string) => void
  columns?: 1 | 2 | 3
  max?: number
}

export default function MultiSelectGrid({
  options, selected, onToggle, columns = 2, max,
}: Props) {
  const cls =
    columns === 1
      ? 'grid grid-cols-1 gap-3'
      : columns === 3
        ? 'grid grid-cols-1 sm:grid-cols-3 gap-3'
        : 'grid grid-cols-1 sm:grid-cols-2 gap-3'

  const isFull = max !== undefined && selected.length >= max

  return (
    <div className={cls}>
      {options.map(opt => {
        const checked = selected.includes(opt.slug)
        const disabled = !checked && isFull
        return (
          <button
            key={opt.slug}
            type="button"
            disabled={disabled}
            onClick={() => onToggle(opt.slug)}
            className={cn(
              'p-3 rounded-xl border-2 text-sm font-medium transition-all flex items-center gap-3 text-left',
              checked
                ? 'border-primary bg-primary/5'
                : 'border-transparent bg-muted/50 hover:bg-muted',
              disabled && 'opacity-40 cursor-not-allowed',
            )}
          >
            <span
              className={cn(
                'w-5 h-5 rounded-md border-2 flex items-center justify-center shrink-0 transition-colors',
                checked ? 'border-primary bg-primary' : 'border-muted-foreground/30',
              )}
            >
              {checked && <Check className="w-3 h-3 text-primary-foreground" />}
            </span>
            <span className="flex-1">{opt.label}</span>
          </button>
        )
      })}
    </div>
  )
}
