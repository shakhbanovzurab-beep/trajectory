import { useMemo, useState } from 'react'
import { ChevronDown } from 'lucide-react'
import { cn } from '@/src/lib/utils'
import { tools, toolLevels } from '@/src/lib/catalogues/construction'

interface Props {
  values: Record<string, number>
  onChange: (values: Record<string, number>) => void
  families?: readonly string[]
}

export default function ToolMatrix({ values, onChange, families }: Props) {
  const grouped = useMemo(() => groupByFamily(tools as readonly Tool[]), [])
  const [showAll, setShowAll] = useState(false)

  const setLevel = (slug: string, level: number) => {
    const current = values[slug] ?? 0
    if (current === level) {
      const { [slug]: _omit, ...rest } = values
      onChange(rest)
    } else {
      onChange({ ...values, [slug]: level })
    }
  }

  const entries = Object.entries(grouped)
  const hasCurated = families !== undefined && families.length > 0
  const curated = hasCurated ? entries.filter(([f]) => families.includes(f)) : entries
  const rest = hasCurated ? entries.filter(([f]) => !families.includes(f)) : []

  return (
    <div className="space-y-6">
      {curated.map(([family, items]) => (
        <FamilyBlock key={family} family={family} items={items} values={values} setLevel={setLevel} />
      ))}
      {rest.length > 0 && !showAll && (
        <button
          type="button"
          onClick={() => setShowAll(true)}
          className="text-sm text-muted-foreground hover:text-foreground flex items-center gap-1.5"
        >
          <ChevronDown className="w-4 h-4" />
          Показать все инструменты
        </button>
      )}
      {showAll && rest.map(([family, items]) => (
        <FamilyBlock key={family} family={family} items={items} values={values} setLevel={setLevel} />
      ))}
      <p className="text-xs text-muted-foreground">
        Нажмите на уровень. Повторное нажатие — сброс. Отмечайте только знакомые инструменты.
      </p>
    </div>
  )
}

interface Tool { slug: string; label: string; family: string }

function groupByFamily(items: readonly Tool[]): Record<string, Tool[]> {
  const out: Record<string, Tool[]> = {}
  for (const t of items) {
    if (!out[t.family]) out[t.family] = []
    out[t.family].push(t)
  }
  return out
}

const FAMILY_LABELS: Record<string, string> = {
  cad_bim: 'CAD / BIM',
  coordination: 'Координация',
  analysis: 'Расчёт',
  estimating: 'Сметы',
  rendering: 'Визуализация',
  graphics: 'Графика',
  gis: 'ГИС / геодезия',
  office: 'Офис',
}

interface FamilyProps {
  family: string
  items: Tool[]
  values: Record<string, number>
  setLevel: (slug: string, level: number) => void
}

function FamilyBlock({ family, items, values, setLevel }: FamilyProps) {
  return (
    <div>
      <h3 className="text-sm font-semibold mb-2 text-muted-foreground">
        {FAMILY_LABELS[family] || family}
      </h3>
      <div className="space-y-1.5">
        {items.map(t => (
          <ToolRow
            key={t.slug}
            tool={t}
            level={values[t.slug] ?? 0}
            setLevel={setLevel}
          />
        ))}
      </div>
    </div>
  )
}

interface RowProps {
  tool: Tool
  level: number
  setLevel: (slug: string, level: number) => void
}

function ToolRow({ tool, level, setLevel }: RowProps) {
  return (
    <div className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-muted/40">
      <span className="text-sm flex-1 truncate">{tool.label}</span>
      <div className="flex gap-1 shrink-0">
        {toolLevels.map(opt => (
          <button
            key={opt.value}
            type="button"
            onClick={() => setLevel(tool.slug, opt.value)}
            title={opt.label}
            className={cn(
              'w-7 h-7 text-xs rounded font-medium transition-colors',
              level >= opt.value
                ? 'bg-primary text-primary-foreground'
                : 'bg-background text-muted-foreground hover:bg-muted',
            )}
          >
            {opt.value}
          </button>
        ))}
      </div>
    </div>
  )
}
