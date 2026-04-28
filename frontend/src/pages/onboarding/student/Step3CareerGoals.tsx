import MultiSelectGrid from '@/src/components/onboarding/MultiSelectGrid'
import SelectableGrid from '@/src/components/onboarding/SelectableGrid'
import { roles, documentationSections, objectTypes } from '@/src/lib/catalogues/construction'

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

const GOALS = [
  { slug: 'real_experience', label: 'Получить опыт реальных задач' },
  { slug: 'find_job', label: 'Найти место с дальнейшим трудоустройством' },
  { slug: 'choose_direction', label: 'Определиться с направлением' },
  { slug: 'close_practice', label: 'Закрыть требования вуза' },
] as const

const CONTINUE = [
  { slug: 'yes_full_employment', label: 'Да, ищу место с трудоустройством' },
  { slug: 'yes_with_studies', label: 'Да, при совмещении с учёбой' },
  { slug: 'no_just_practice', label: 'Только практика' },
] as const

interface Props {
  value: Step3State
  onChange: (next: Step3State) => void
}

export default function Step3CareerGoals({ value, onChange }: Props) {
  const set = <K extends keyof Step3State>(key: K, v: Step3State[K]) =>
    onChange({ ...value, [key]: v })

  const toggle = (key: 'target_roles' | 'documentation_sections' | 'object_types', slug: string) => {
    const current = value[key]
    const next = current.includes(slug) ? current.filter(s => s !== slug) : [...current, slug]
    set(key, next)
  }

  return (
    <div className="space-y-6">
      <Block label="На какие роли вы целитесь *">
        <MultiSelectGrid
          options={ROLE_OPTIONS}
          selected={value.target_roles}
          onToggle={s => toggle('target_roles', s)}
          columns={2}
        />
      </Block>
      <Block label="По каким разделам документации вам интересно работать *">
        <MultiSelectGrid
          options={SECTION_OPTIONS}
          selected={value.documentation_sections}
          onToggle={s => toggle('documentation_sections', s)}
          columns={2}
        />
      </Block>
      <Block label="Типы объектов">
        <MultiSelectGrid
          options={OBJECT_OPTIONS}
          selected={value.object_types}
          onToggle={s => toggle('object_types', s)}
          columns={2}
        />
      </Block>
      <Block label="Главная цель практики *">
        <SelectableGrid
          options={GOALS}
          selected={value.practice_goal}
          onSelect={s => set('practice_goal', s)}
          columns={2}
        />
      </Block>
      <Block label="Готовы ли продолжить работу после практики">
        <SelectableGrid
          options={CONTINUE}
          selected={value.continue_after_practice}
          onSelect={s => set('continue_after_practice', s)}
          columns={1}
        />
      </Block>
      <Block label="О себе и куда хотите расти">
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
