import { useEffect, useRef } from 'react'
import { Wrench, Scale, Sparkles } from 'lucide-react'
import Chips from '@/src/components/onboarding/Chips'
import Section from '@/src/components/onboarding/Section'
import {
  specializedSkills, normativeDocs, aiTools,
} from '@/src/lib/catalogues/construction'
import { trackForDirection } from '@/src/lib/constructionTracks'
import type { Step5State } from './Step5SpecializedSkills.state'

const SKILL_OPTS = specializedSkills.map(s => ({ slug: s.slug, label: s.label }))
const NORMATIVE_OPTS = normativeDocs.map(n => ({ slug: n.slug, label: n.label }))
const AI_OPTS = aiTools.map(a => ({ slug: a.slug, label: a.label }))

interface Props {
  value: Step5State
  onChange: (next: Step5State) => void
  direction?: string
}

export default function Step5SpecializedSkills({ value, onChange, direction }: Props) {
  const track = trackForDirection(direction)
  const seeded = useRef(false)

  useEffect(() => {
    if (seeded.current || !track) return
    seeded.current = true
    // One-time default seed into parent form state (guarded by ref). Intentional.
    // react-doctor-disable-next-line react-doctor/no-event-handler
    if (value.ai_tools.length === 0) {
      // react-doctor-disable-next-line react-doctor/no-prop-callback-in-effect
      onChange({ ...value, ai_tools: ['none'] })
    }
  }, [track, value, onChange])

  const toggle = (key: keyof Step5State, slug: string) => {
    const current = value[key]
    const next = current.includes(slug) ? current.filter(s => s !== slug) : [...current, slug]
    onChange({ ...value, [key]: next })
  }

  return (
    <div className="space-y-7">
      <Section
        icon={Wrench}
        title="Профессиональные навыки"
        hint="Что умеете — отметьте до 10 ключевых навыков"
        required
        count={value.specialized_skills.length}
      >
        <Chips
          options={SKILL_OPTS}
          curatedSlugs={track?.specialized_skills}
          selected={value.specialized_skills}
          onToggle={s => toggle('specialized_skills', s)}
          max={10}
        />
      </Section>

      <Section
        icon={Scale}
        title="Нормативная документация"
        hint="Стандарты и кодексы, с которыми работали"
        count={value.normative_docs.length}
      >
        <Chips
          options={NORMATIVE_OPTS}
          curatedSlugs={track?.normative_docs}
          selected={value.normative_docs}
          onToggle={s => toggle('normative_docs', s)}
        />
      </Section>

      <Section
        icon={Sparkles}
        title="ИИ и нейросети"
        hint="Нейросети, которые применяете в проектной работе"
        count={value.ai_tools.length}
      >
        <Chips
          options={AI_OPTS}
          curatedSlugs={track?.ai_tools}
          selected={value.ai_tools}
          onToggle={s => toggle('ai_tools', s)}
        />
      </Section>
    </div>
  )
}
