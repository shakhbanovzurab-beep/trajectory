import { useEffect } from 'react'
import { Star, MapPin, Clock, CalendarDays, Wallet, Plane, Laptop } from 'lucide-react'
import { Input } from '@/src/components/ui/input'
import Chips from '@/src/components/onboarding/Chips'
import Section from '@/src/components/onboarding/Section'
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

const SOFT_OPTS = softSkills.map(s => ({ slug: s.slug, label: s.label }))
const FORMAT_OPTS = workFormats.map(w => ({ slug: w.slug, label: w.label }))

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
    // eslint_disable-next-line react-hooks/exhaustive-deps
  }, [course])

  const toggle = (key: 'soft_skills' | 'work_format', slug: string) => {
    const current = value[key]
    const next = current.includes(slug) ? current.filter(s => s !== slug) : [...current, slug]
    onChange({ ...value, [key]: next })
  }

  const set = <K extends keyof Step7State>(key: K, v: Step7State[K]) =>
    onChange({ ...value, [key]: v })

  return (
    <div className="space-y-7">
      <Section
        icon={Star}
        title="Сильные стороны"
        hint="Отметьте до 5 ваших сильных сторон"
        count={value.soft_skills.length}
      >
        <Chips
          options={SOFT_OPTS}
          selected={value.soft_skills}
          onToggle={s => toggle('soft_skills', s)}
          max={5}
        />
      </Section>

      <Section
        icon={MapPin}
        title="Формат работы"
        hint="Где готовы работать — выберите подходящие варианты"
        required
        count={value.work_format.length}
      >
        <Chips
          options={FORMAT_OPTS}
          selected={value.work_format}
          onToggle={s => toggle('work_format', s)}
        />
      </Section>

      <Section icon={Clock} title="Нагрузка в неделю" hint="Сколько времени готовы уделять" required>
        <SelectableGrid
          options={LOADS}
          selected={value.weekly_load}
          onSelect={s => set('weekly_load', s)}
          columns={2}
        />
      </Section>

      <Section icon={CalendarDays} title="Сроки практики" hint="Желаемые даты начала и окончания">
        <div className="grid grid-cols-2 gap-3">
          <Input
            type="date"
            value={value.practice_start}
            onChange={e => set('practice_start', e.target.value)}
          />
          <Input
            type="date"
            value={value.practice_end}
            onChange={e => set('practice_end', e.target.value)}
          />
        </div>
      </Section>

      <Section icon={Wallet} title="Ожидания по оплате" hint="Что для вас приемлемо">
        <div className="space-y-3">
          <SelectableGrid
            options={PAY}
            selected={value.pay_expectation}
            onSelect={s => set('pay_expectation', s)}
            columns={2}
          />
          {value.pay_expectation === 'mandatory' && (
            <div className="space-y-1.5">
              <span className="text-xs text-muted-foreground block">Минимум, руб./мес</span>
              <Input
                type="number"
                min="0"
                value={value.pay_min}
                onChange={e => set('pay_min', e.target.value)}
              />
            </div>
          )}
        </div>
      </Section>

      <Section icon={Plane} title="Командировки" hint="Готовы ли к выездам">
        <SelectableGrid
          options={YES_NO_DEPENDS}
          selected={value.travel_ready}
          onSelect={s => set('travel_ready', s)}
          columns={3}
        />
      </Section>

      <Section icon={Laptop} title="Свой ноутбук с ПО" hint="Есть ли рабочее устройство с нужными программами">
        <SelectableGrid
          options={YES_NO_DEPENDS}
          selected={value.own_laptop}
          onSelect={s => set('own_laptop', s)}
          columns={3}
        />
      </Section>
    </div>
  )
}
