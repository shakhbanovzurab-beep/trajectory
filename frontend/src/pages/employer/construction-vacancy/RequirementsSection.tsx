import MultiSelectGrid from '@/src/components/onboarding/MultiSelectGrid'
import ToolRequirementsMatrix, { ToolRequirement } from '@/src/components/onboarding/ToolRequirementsMatrix'
import { documentationSections, normativeDocs } from '@/src/lib/catalogues/construction'

export interface RequirementsState {
  documentation_section: string[]
  required_tools: ToolRequirement[]
  required_normatives: string[]
}

export const REQUIREMENTS_INITIAL: RequirementsState = {
  documentation_section: [],
  required_tools: [],
  required_normatives: [],
}

export function requirementsIsValid(s: RequirementsState): boolean {
  return s.required_tools.length > 0 && s.documentation_section.length > 0
}

const DOC_OPTIONS = documentationSections.map(s => ({
  slug: s.slug,
  label: `${s.label} — ${s.full_name}`,
}))
const NORM_OPTIONS = normativeDocs.map(n => ({ slug: n.slug, label: n.label }))

interface Props {
  value: RequirementsState
  onChange: (next: RequirementsState) => void
}

export default function RequirementsSection({ value, onChange }: Props) {
  const toggle = (key: 'documentation_section' | 'required_normatives', slug: string) => {
    const cur = value[key]
    onChange({
      ...value,
      [key]: cur.includes(slug) ? cur.filter(x => x !== slug) : [...cur, slug],
    })
  }

  return (
    <div className="space-y-6">
      <Block label="Раздел проектной документации *">
        <MultiSelectGrid
          options={DOC_OPTIONS}
          selected={value.documentation_section}
          onToggle={s => toggle('documentation_section', s)}
          columns={2}
        />
      </Block>
      <Block label="Требуемое ПО (с уровнем) *">
        <ToolRequirementsMatrix
          values={value.required_tools}
          onChange={t => onChange({ ...value, required_tools: t })}
        />
      </Block>
      <Block label="Нормативная документация — ожидается знание">
        <MultiSelectGrid
          options={NORM_OPTIONS}
          selected={value.required_normatives}
          onToggle={s => toggle('required_normatives', s)}
          columns={2}
        />
      </Block>
    </div>
  )
}

function Block({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <span className="text-sm font-medium block">{label}</span>
      {children}
    </div>
  )
}
