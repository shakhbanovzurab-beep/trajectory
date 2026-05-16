import { useEffect, useRef } from 'react'
import { Target, FileText, Building2, Flag, Handshake, PenLine } from 'lucide-react'
import Chips from '@/src/components/onboarding/Chips'
import Section from '@/src/components/onboarding/Section'
import SelectableGrid from '@/src/components/onboarding/SelectableGrid'
import { Textarea } from '@/src/components/ui/textarea'
import {
  roles, documentationSections, objectTypes,
  practiceGoals, continueAfter,
  practiceGoalsByLevel, continueAfterByLevel,
} from '@/src/lib/catalogues/construction'
import { trackForDirection } from '@/src/lib/constructionTracks'

export interface Step3State {
  target_roles: string[]
  documentation_sections: string[]
  object_types: string[]
  practice_goal: string | null
  continue_after_practice: string | null
  about_me: string
}

export const STEP3_INITIAL: Step3State = {
  target_roles: [],
  documentation_sections: [],
  object_types: [],
  practice_goal: null,
  continue_after_practice: null,
  about_me: '',
}

export function step3IsValid(s: Step3State): boolean {
  return s.target_roles.length > 0 && s.documentation_sections.length > 0 && !!s.practice_goal
}

const ABOUT_MAX = 1500

const ROLE_OPTIONS = roles.map(r => ({ slug: r.slug, label: r.label }))
const SECTION_OPTIONS = documentationSections.map(s => ({
  slug: s.slug,
  label: s.label,
  title: s.full_name,
}))
const OBJECT_OPTIONS = objectTypes.map(o => ({ slug: o.slug, label: o.label }))

const GOAL_LABEL: Record<string, string> = Object.fromEntries(practiceGoals.map(g => [g.slug, g.label]))
const CONTINUE_LABEL: Record<string, string> = Object.fromEntries(continueAfter.map(c => [c.slug, c.label]))
const ALL_GOAL_SLUGS = practiceGoals.map(g => g.slug)
const ALL_CONTINUE_SLUGS = continueAfter.map(c => c.slug)

function optionsFor(slugs: readonly string[], labels: Record<string, string>) {
  return slugs.map(s => ({ slug: s, label: labels[s] ?? s }))
}

interface Props {
  value: Step3State
  onChange: (next: Step3State) => void
  direction?: string
  level?: string
}

type ListKey = 'target_roles' | 'documentation_sections' | 'object_types'

export default function Step3CareerGoals({ value, onChange, direction, level }: Props) {
  const track = trackForDirection(direction)
  const seeded = useRef(false)

  useEffect(() => {
    if (seeded.current || !track) return
    seeded.current = true
    if (value.object_types.length === 0) {
      onChange({ ...value, object_types: ['any'] })
    }
  }, [track, value, onChange])

  const set = <K extends keyof Step3State>(key: K, v: Step3State[K]) =>
    onChange({ ...value, [key]: v })

  const toggle = (key: ListKey, slug: string) => {
    const current = value[key]
    const next = current.includes(slug) ? current.filter(s => s !== slug) : [...current, slug]
    set(key, next)
  }

  const goalSlugs =
    (practiceGoalsByLevel as Record<string, readonly string[]>)[level ?? ''] ?? ALL_GOAL_SLUGS
  const continueSlugs =
    (continueAfterByLevel as Record<string, readonly string[]>)[level ?? ''] ?? ALL_CONTINUE_SLUGS

  return (
    <div className="space-y-7">
      <Section
        icon={Target}
        title="На какие роли вы целитесь"
        hint="Кем хотите работать — выберите одну или несколько"
        required
        count={value.target_roles.length}
      >
        <Chips
          options={ROLE_OPTIONS}
          curatedSlugs={track?.roles}
          selected={value.target_roles}
          onToggle={s => toggle('target_roles', s)}
        />
      </Section>

      <Section
        icon={FileText}
        title="Разделы документации"
        hint="Разделы проектной документации, которые вам интересны"
        required
        count={value.documentation_sections.length}
      >
        <Chips
          options={SECTION_OPTIONS}
          curatedSlugs={track?.documentation_sections}
          selected={value.documentation_sections}
          onToggle={s => toggle('documentation_sections', s)}
        />
      </Section>

      <Section
        icon={Building2}
        title="Типы объектов"
        hint="На каких объектах хотите работать"
        count={value.object_types.length}
      >
        <Chips
          options={OBJECT_OPTIONS}
          curatedSlugs={track?.object_types}
          selected={value.object_types}
          onToggle={s => toggle('object_types', s)}
        />
      </Section>

      <Section icon={Flag} title="Главная цель практики" hint="Что для вас важнее всего" required>
        <SelectableGrid
          options={optionsFor(goalSlugs, GOAL_LABEL)}
          selected={value.practice_goal}
          onSelect={s => set('practice_goal', s)}
          columns={2}
        />
      </Section>

      <Section
        icon={Handshake}
        title="Готовы продолжить после практики?"
        hint="Ваши планы после завершения практики"
      >
        <SelectableGrid
          options={optionsFor(continueSlugs, CONTINUE_LABEL)}
          selected={value.continue_after_practice}
          onSelect={s => set('continue_after_practice', s)}
          columns={1}
        />
      </Section>

      <Section icon={PenLine} title="О себе и куда хотите расти" hint="Необязательно, но помогает работодателю">
        <Textarea
          value={value.about_me}
          onChange={e => set('about_me', e.target.value)}
          rows={4}
          maxLength={ABOUT_MAX}
          placeholder="Пара предложений о ваших интересах и целях…"
        />
        <div className="text-right text-xs text-muted-foreground mt-1">
          {value.about_me.length} / {ABOUT_MAX}
        </div>
      </Section>
    </div>
  )
}

