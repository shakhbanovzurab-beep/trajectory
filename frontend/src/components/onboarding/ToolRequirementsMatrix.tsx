import { useMemo } from 'react'
import { cn } from '@/src/lib/utils'
import { tools, toolLevels } from '@/src/lib/catalogues/construction'

interface Tool { slug: string; label: string; family: string }

export interface ToolRequirement {
  tool_slug: string
  min_level: number
  must: boolean
}

interface Props {
  values: ToolRequirement[]
  onChange: (next: ToolRequirement[]) => void
}

export default function ToolRequirementsMatrix({ values, onChange }: Props) {
  const grouped = useMemo(() => groupByFamily(tools as readonly Tool[]), [])
  const bySlug = new Map(values.map(r => [r.tool_slug, r]))

  const setLevel = (slug: string, level: number) => {
    const existing = bySlug.get(slug)
    if (existing && existing.min_level === level) {
      onChange(values.filter(r => r.tool_slug !== slug))
    } else if (existing) {
      onChange(values.map(r => (r.tool_slug === slug ? { ...r, min_level: level } : r)))
    } else {
      onChange([...values, { tool_slug: slug, min_level: level, must: false }])
    }
  }

  const toggleMust = (slug: string) => {
    onChange(values.map(r => (r.tool_slug === slug ? { ...r, must: !r.must } : r)))
  }

  return (
    <div className="space-y-6">
      {Object.entries(grouped).map(([family, items]) => (
        <FamilyBlock
          key={family}
          family={family}
          items={items}
          bySlug={bySlug}
          setLevel={setLevel}
          toggleMust={toggleMust}
        />
      ))}
      <p className="text-xs text-muted-foreground">
        Кликните уровень = минимум, который ожидаете. Повторный клик — снять. Галочка «★» = обязательный (студент без этого уровня будет отсеян).
      </p>
    </div>
  )
}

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
  bySlug: Map<string, ToolRequirement>
  setLevel: (slug: string, level: number) => void
  toggleMust: (slug: string) => void
}

function FamilyBlock({ family, items, bySlug, setLevel, toggleMust }: FamilyProps) {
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
            req={bySlug.get(t.slug)}
            setLevel={setLevel}
            toggleMust={toggleMust}
          />
        ))}
      </div>
    </div>
  )
}

interface RowProps {
  tool: Tool
  req: ToolRequirement | undefined
  setLevel: (slug: string, level: number) => void
  toggleMust: (slug: string) => void
}

function ToolRow({ tool, req, setLevel, toggleMust }: RowProps) {
  const level = req?.min_level ?? 0
  const must = req?.must ?? false
  return (
    <div className="flex items-center gap-2 px-3 py-1.5 rounded-md bg-muted/40">
      <span className="text-sm flex-1 truncate">{tool.label}</span>
      <button
        type="button"
        onClick={() => req && toggleMust(tool.slug)}
        disabled={!req}
        className={cn(
          'w-7 h-7 text-xs rounded font-bold transition-colors',
          must ? 'bg-amber-500 text-white' : 'bg-background text-muted-foreground hover:bg-muted',
          !req && 'opacity-30 cursor-not-allowed',
        )}
        title={must ? 'Обязательный' : 'Сделать обязательным'}
      >
        ★
      </button>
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
