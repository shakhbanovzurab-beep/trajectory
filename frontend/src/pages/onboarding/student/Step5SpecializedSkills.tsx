import MultiSelectGrid from '@/src/components/onboarding/MultiSelectGrid'
import {
  specializedSkills, normativeDocs, aiTools,
} from '@/src/lib/catalogues/construction'

export interface Step5State {
  specialized_skills: string[]
  normative_docs: string[]
  ai_tools: string[]
}

export const STEP5_INITIAL: Step5State = {
  specialized_skills: [],
  normative_docs: [],
  ai_tools: [],
}

export function step5IsValid(s: Step5State): boolean {
  return s.specialized_skills.length > 0
}

const SKILL_OPTS = specializedSkills.map(s => ({ slug: s.slug, label: s.label }))
const NORMATIVE_OPTS = normativeDocs.map(n => ({ slug: n.slug, label: n.label }))
const AI_OPTS = aiTools.map(a => ({ slug: a.slug, label: a.label }))

interface Props {
  value: Step5State
  onChange: (next: Step5State) => void
}

export default function Step5SpecializedSkills({ value, onChange }: Props) {
  const toggle = (key: keyof Step5State, slug: string) => {
    const current = value[key]
    const next = current.includes(slug) ? current.filter(s => s !== slug) : [...current, slug]
    onChange({ ...value, [key]: next })
  }

  return (
    <div className="space-y-6">
      <Block label="Профессиональные навыки (до 10) *">
        <MultiSelectGrid
          options={SKILL_OPTS}
          selected={value.specialized_skills}
          onToggle={s => toggle('specialized_skills', s)}
          columns={2}
          max={10}
        />
      </Block>
      <Block label="Нормативная документация — с чем работали">
        <MultiSelectGrid
          options={NORMATIVE_OPTS}
          selected={value.normative_docs}
          onToggle={s => toggle('normative_docs', s)}
          columns={2}
        />
      </Block>
      <Block label="ИИ / нейросети в проектной деятельности">
        <MultiSelectGrid
          options={AI_OPTS}
          selected={value.ai_tools}
          onToggle={s => toggle('ai_tools', s)}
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
