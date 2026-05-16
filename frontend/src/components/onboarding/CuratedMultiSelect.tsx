import { useState } from 'react'
import { ChevronDown } from 'lucide-react'
import MultiSelectGrid from './MultiSelectGrid'

interface Option {
  slug: string
  label: string
}

interface Props {
  options: readonly Option[]
  curatedSlugs: readonly string[] | null | undefined
  selected: string[]
  onToggle: (slug: string) => void
  columns?: 1 | 2 | 3
  max?: number
}

/**
 * MultiSelectGrid that shows a curated subset by default and reveals the rest
 * of the catalogue behind a "Показать все" expander. Already-selected options
 * outside the curated set are pinned into the curated block so a choice is
 * never hidden. Falls back to the full grid when no curated set is given.
 */
export default function CuratedMultiSelect({
  options, curatedSlugs, selected, onToggle, columns = 2, max,
}: Props) {
  const [showAll, setShowAll] = useState(false)

  if (!curatedSlugs || curatedSlugs.length === 0) {
    return (
      <MultiSelectGrid
        options={options}
        selected={selected}
        onToggle={onToggle}
        columns={columns}
        max={max}
      />
    )
  }

  const visible = new Set<string>([...curatedSlugs, ...selected])
  const curated = options.filter(o => visible.has(o.slug))
  const rest = options.filter(o => !visible.has(o.slug))

  return (
    <div className="space-y-3">
      <MultiSelectGrid
        options={curated}
        selected={selected}
        onToggle={onToggle}
        columns={columns}
        max={max}
      />
      {rest.length > 0 && !showAll && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1.5"
        >
          <ChevronDown className="w-4 h-4" />
          Показать все ({rest.length})
        </button>
      )}
      {showAll && rest.length > 0 && (
        <MultiSelectGrid
          options={rest}
          selected={selected}
          onToggle={onToggle}
          columns={columns}
          max={max}
        />
      )}
    </div>
  )
}
