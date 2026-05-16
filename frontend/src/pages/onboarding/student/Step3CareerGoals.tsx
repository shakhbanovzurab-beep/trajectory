import { useEffect, useRef } from 'react'
import CuratedMultiSelect from '@/src/components/onboarding/CuratedMultiSelect'
import SelectableGrid from '@/src/components/onboarding/SelectableGrid'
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

const ROLE_OPTIONS = roles.map(r => ({ slug: r.slug, label: r.label }))
const SECTION_OPTIONS = documentationSections.map(s => ({
  slug: s.slug,
  label: `${s.label} — ${s.full_name}`,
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
    <div className="space-y-6">
      <Block label="На какие роли вы целитесь *">
        <CuratedMultiSelect
          options={ROLE_OPTIONS}
          curatedSlugs={track?.roles}
          selected={value.target_roles}
          onToggle={s => toggle('target_roles', s)}
          columns={2}
        />
      </Block>
      <Block label="По каким разделам документации вам интересно работать *">
        <CuratedMultiSelect
          options={SECTION_OPTIONS}
          curatedSlugs={track?.documentation_sections}
          selected={value.documentation_sections}
          onToggle={s => toggle('documentation_sections', s)}
          columns={2}
        />
      </Block>
      <Block label="Типы объектов">
        <CuratedMultiSelect
          options={OBJECT_OPTIONS}
          curatedSlugs={track?.object_types}
          selected={value.object_types}
          onToggle={s => toggle('object_types', s)}
          columns={2}
        />
      </Block>
      <Block label="Главная цель практики *">
        <SelectableGrid
          options={optionsFor(goalSlugs, GOAL_LABEL)}
          selected={value.practice_goal}
          onSelect={s => set('practice_goal', s)}
          columns={2}
        />
      </Block>
      <Block label="Готовы ли продолжить работу после практики">
        <SelectableGrid
          options={optionsFor(continueSlugs, CONTINUE_LABEL)}
          selected={value.continue_after_practice}
          onSelect={s => set('continue_after_practice', s)}
          columns={1}
        />
      </Block>
      <Block label="О себе и куда хотите расти (необязательно)">
        <textarea
          value={value.about_me}
          onChange={e => set('about_me', e.target.value)}
          rows={4}
          maxLength={1500}
          className="w-full p-3 rounded-md border border-input bg-background text-sm"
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
