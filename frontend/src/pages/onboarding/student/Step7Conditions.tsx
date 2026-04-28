import { useEffect } from 'react'
import { Input } from '@/src/components/ui/input'
import MultiSelectGrid from '@/src/components/onboarding/MultiSelectGrid'
import SelectableGrid from '@/src/components/onboarding/SelectableGrid'
import { softSkills, workFormats } from '@/src/lib/catalogues/construction'

export interface Step7State {
  soft_skills: string[]
  work_format: string[]
  weekly_load: string | null
  practice_start: string
  practice_end: string
  pay_expectation: string | null
  pay_min: string
  travel_ready: string | null
  own_laptop: string | null
}

export const STEP7_INITIAL: Step7State = {
  soft_skills: [],
  work_format: [],
  weekly_load: null,
  practice_start: '',
  practice_end: '',
  pay_expectation: null,
  pay_min: '',
  travel_ready: null,
  own_laptop: null,
}

export function step7IsValid(s: Step7State): boolean {
  return s.work_format.length > 0 && !!s.weekly_load
}

const LOADS = [
  { slug: 'lt10', label: 'до 10 ч/нед' },
  { slug: 'b10_20', label: '10–20 ч/нед' },
  { slug: 'b20_40', label: '20–40 ч/нед' },
  { slug: 'fulltime', label: 'fulltime' },
] as const

const PAY = [
  { slug: 'not_important', label: 'Не важно' },
  { slug: 'experience_only', label: 'Только опыт' },
  { slug: 'desired', label: 'Желательна оплата' },
  { slug: 'mandatory', label: 'Только оплачиваемая' },
] as const

const YES_NO_DEPENDS = [
  { slug: 'yes', label: 'Да' },
  { slug: 'no', label: 'Нет' },
  { slug: 'depends', label: 'По договорённости' },
] as const

const COURSE_DATE_HINTS: Record<number, [string, string]> = {
  3: ['06-01', '06-27'],
  4: ['04-06', '05-16'],
}

interface Props {
  value: Step7State
  onChange: (next: Step7State) => void
  course: number | null
}

export default function Step7Conditions({ value, onChange, course }: Props) {
  useEffect(() => {
    if (course && !value.practice_start && COURSE_DATE_HINTS[course]) {
      const year = new Date().getFullYear()
      const [s, e] = COURSE_DATE_HINTS[course]
      onChange({ ...value, practice_start: `${year}-${s}`, practice_end: `${year}-${e}` })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [course])

  const toggle = (key: 'soft_skills' | 'work_format', slug: string) => {
    const current = value[key]
    const next = current.includes(slug) ? current.filter(s => s !== slug) : [...current, slug]
    onChange({ ...value, [key]: next })
  }

  const set = <K extends keyof Step7State>(key: K, v: Step7State[K]) =>
    onChange({ ...value, [key]: v })

  return (
    <div className="space-y-6">
      <Block label="Сильные стороны (до 5)">
        <MultiSelectGrid
          options={softSkills}
          selected={value.soft_skills}
          onToggle={s => toggle('soft_skills', s)}
          columns={2}
          max={5}
        />
      </Block>
      <Block label="Формат работы *">
        <MultiSelectGrid
          options={workFormats}
          selected={value.work_format}
          onToggle={s => toggle('work_format', s)}
          columns={2}
        />
      </Block>
      <Block label="Нагрузка в неделю *">
        <SelectableGrid
          options={LOADS}
          selected={value.weekly_load}
          onSelect={s => set('weekly_load', s)}
          columns={2}
        />
      </Block>
      <DateBlock value={value} onChange={onChange} />
      <Block label="Ожидания по оплате">
        <SelectableGrid
          options={PAY}
          selected={value.pay_expectation}
          onSelect={s => set('pay_expectation', s)}
          columns={2}
        />
      </Block>
      {value.pay_expectation === 'mandatory' && (
        <Block label="Минимум, руб./мес">
          <Input
            type="number"
            min="0"
            value={value.pay_min}
            onChange={e => set('pay_min', e.target.value)}
          />
        </Block>
      )}
      <Block label="Готовность к командировкам">
        <SelectableGrid
          options={YES_NO_DEPENDS}
          selected={value.travel_ready}
          onSelect={s => set('travel_ready', s)}
          columns={3}
        />
      </Block>
      <Block label="Свой ноутбук с ПО">
        <SelectableGrid
          options={YES_NO_DEPENDS}
          selected={value.own_laptop}
          onSelect={s => set('own_laptop', s)}
          columns={3}
        />
      </Block>
    </div>
  )
}

function DateBlock({ value, onChange }: { value: Step7State; onChange: (s: Step7State) => void }) {
  return (
    <Block label="Сроки практики">
      <div className="grid grid-cols-2 gap-3">
        <Input
          type="date"
          value={value.practice_start}
          onChange={e => onChange({ ...value, practice_start: e.target.value })}
        />
        <Input
          type="date"
          value={value.practice_end}
          onChange={e => onChange({ ...value, practice_end: e.target.value })}
        />
      </div>
    </Block>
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
