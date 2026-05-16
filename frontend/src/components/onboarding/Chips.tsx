import { useState } from 'react'
import { Check, Plus } from 'lucide-react'
import { cn } from '@/src/lib/utils'

interface ChipOption {
  slug: string
  label: string
  title?: string
}

interface Props {
  options: readonly ChipOption[]
  curatedSlugs?: readonly string[] | null
  selected: string[]
  onToggle: (slug: string) => void
  max?: number
}

/**
 * Compact pill multi-select. Shows a curated subset first and reveals the rest
 * behind an "ещё N" chip. Selected options outside the curated set stay pinned.
 */
export default function Chips({ options, curatedSlugs, selected, onToggle, max }: Props) {
  const [showAll, setShowAll] = useState(false)
  const isFull = max !== undefined && selected.length >= max

  const hasCurated = !!curatedSlugs && curatedSlugs.length > 0
  const visible = hasCurated ? new Set<string>([...curatedSlugs, ...selected]) : null
  const curated = visible ? options.filter(o => visible.has(o.slug)) : options
  const rest = visible ? options.filter(o => !visible.has(o.slug)) : []

  const renderChip = (o: ChipOption) => (
    <Chip
      key={o.slug}
      option={o}
      checked={selected.includes(o.slug)}
      disabled={!selected.includes(o.slug) && isFull}
      onToggle={onToggle}
    />
  )

  return (
    <div className="flex flex-wrap gap-2">
      {curated.map(renderChip)}
      {rest.length > 0 && !showAll && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-sm
                     text-muted-foreground border border-dashed border-border hover:bg-muted transition-colors"
        >
          <Plus className="w-3.5 h-3.5" /> ещё {rest.length}
        </button>
      )}
      {showAll && rest.map(renderChip)}
    </div>
  )
}

interface ChipProps {
  option: ChipOption
  checked: boolean
  disabled: boolean
  onToggle: (slug: string) => void
}

function Chip({ option, checked, disabled, onToggle }: ChipProps) {
  return (
    <button
      type="button"
      disabled={disabled}
      title={option.title ?? option.label}
      onClick={() => onToggle(option.slug)}
      className={cn(
        'inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-sm font-medium',
        'border transition-all',
        checked
          ? 'bg-primary text-primary-foreground border-primary shadow-sm'
          : 'bg-muted/50 border-transparent text-foreground hover:bg-muted',
        disabled && 'opacity-40 cursor-not-allowed',
      )}
    >
      {checked && <Check className="w-3.5 h-3.5 shrink-0" />}
      {option.label}
    </button>
  )
}
