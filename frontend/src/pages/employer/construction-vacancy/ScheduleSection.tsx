import { Input } from '@/src/components/ui/input'
import MultiSelectGrid from '@/src/components/onboarding/MultiSelectGrid'

export interface ScheduleState {
  target_courses: number[]
  duration_weeks: string
  hours_per_week: string
  start_date: string
  end_date: string
  salary_from: string
  salary_to: string
}

export const SCHEDULE_INITIAL: ScheduleState = {
  target_courses: [],
  duration_weeks: '',
  hours_per_week: '',
  start_date: '',
  end_date: '',
  salary_from: '',
  salary_to: '',
}

export function scheduleIsValid(s: ScheduleState): boolean {
  return s.target_courses.length > 0
}

const COURSES = [
  { slug: '1', label: '1 курс' },
  { slug: '2', label: '2 курс' },
  { slug: '3', label: '3 курс' },
  { slug: '4', label: '4 курс' },
  { slug: '5', label: '5 курс' },
  { slug: '6', label: 'Магистратура' },
] as const

interface Props {
  value: ScheduleState
  onChange: (next: ScheduleState) => void
}

export default function ScheduleSection({ value, onChange }: Props) {
  const toggleCourse = (slug: string) => {
    const c = Number(slug)
    const cur = value.target_courses
    onChange({
      ...value,
      target_courses: cur.includes(c) ? cur.filter(x => x !== c) : [...cur, c],
    })
  }

  return (
    <div className="space-y-5">
      <Field label="Целевые курсы студентов *">
        <MultiSelectGrid
          options={COURSES}
          selected={value.target_courses.map(String)}
          onToggle={toggleCourse}
          columns={3}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Длительность (недель)">
          <Input
            type="number" min="1" max="52"
            value={value.duration_weeks}
            onChange={e => onChange({ ...value, duration_weeks: e.target.value })}
          />
        </Field>
        <Field label="Часов в неделю">
          <Input
            type="number" min="1" max="60"
            value={value.hours_per_week}
            onChange={e => onChange({ ...value, hours_per_week: e.target.value })}
          />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Дата начала">
          <Input
            type="date"
            value={value.start_date}
            onChange={e => onChange({ ...value, start_date: e.target.value })}
          />
        </Field>
        <Field label="Дата окончания">
          <Input
            type="date"
            value={value.end_date}
            onChange={e => onChange({ ...value, end_date: e.target.value })}
          />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Зарплата от (руб./мес)">
          <Input
            type="number" min="0"
            value={value.salary_from}
            onChange={e => onChange({ ...value, salary_from: e.target.value })}
          />
        </Field>
        <Field label="Зарплата до (руб./мес)">
          <Input
            type="number" min="0"
            value={value.salary_to}
            onChange={e => onChange({ ...value, salary_to: e.target.value })}
          />
        </Field>
      </div>
    </div>
  )
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <span className="text-sm font-medium block">{label}</span>
      {children}
    </div>
  )
}
