import { cn } from '@/src/lib/utils'

interface Option {
  slug: string
  label: string
}

interface Props {
  options: readonly Option[]
  selected: string | null
  onSelect: (slug: string) => void
  columns?: 1 | 2 | 3
}

export default function SelectableGrid({ options, selected, onSelect, columns = 2 }: Props) {
  const cls =
    columns === 1
      ? 'grid grid-cols-1 gap-3'
      : columns === 3
        ? 'grid grid-cols-1 sm:grid-cols-3 gap-3'
        : 'grid grid-cols-1 sm:grid-cols-2 gap-3'

  return (
    <div className={cls}>
      {options.map(opt => (
        <button
          key={opt.slug}
          type="button"
          onClick={() => onSelect(opt.slug)}
          className={cn(
            'p-3 rounded-xl border-2 text-sm font-medium transition-all text-left',
            selected === opt.slug
              ? 'border-primary bg-primary/5'
              : 'border-transparent bg-muted/50 hover:bg-muted',
          )}
        >
          {opt.label}
        </button>
      ))}
    </div>
  )
}
