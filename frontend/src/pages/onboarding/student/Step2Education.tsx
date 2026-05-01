import { Input } from '@/src/components/ui/input'
import SelectableGrid from '@/src/components/onboarding/SelectableGrid'
import { directionPrograms } from '@/src/lib/catalogues/construction'

export interface Step2State {
  university: string
  course: number | null
  direction_program: string
  gpa: string
}

export const STEP2_INITIAL: Step2State = {
  university: 'ДГТУ',
  course: 4,
  direction_program: 'construction',
  gpa: '',
}

export function step2IsValid(s: Step2State): boolean {
  return s.university.trim().length >= 2 && s.course !== null && !!s.direction_program
}

const COURSES = [
  { slug: '2', label: '2 курс' },
  { slug: '3', label: '3 курс' },
  { slug: '4', label: '4 курс' },
  { slug: '5', label: 'Выпускник' },
  { slug: '6', label: '1 курс Магистратуры' },
  { slug: '7', label: '2 курс Магистратуры' },
] as const

interface Props {
  value: Step2State
  onChange: (next: Step2State) => void
}

export default function Step2Education({ value, onChange }: Props) {
  const set = <K extends keyof Step2State>(key: K, v: Step2State[K]) =>
    onChange({ ...value, [key]: v })

  return (
    <div className="space-y-4">
      <Field label="Вуз *">
        <Input value={value.university} onChange={e => set('university', e.target.value)} />
      </Field>
      <Field label="Курс *">
        <SelectableGrid
          options={COURSES}
          selected={value.course ? String(value.course) : null}
          onSelect={s => set('course', Number(s))}
          columns={3}
        />
      </Field>
      <Field label="Направление подготовки *">
        <SelectableGrid
          options={directionPrograms}
          selected={value.direction_program}
          onSelect={s => set('direction_program', s)}
          columns={2}
        />
      </Field>
      <Field label="Средний балл (за последний семестр, 0–100)">
        <Input
          type="number"
          step="0.1"
          min="0"
          max="100"
          value={value.gpa}
          onChange={e => set('gpa', e.target.value)}
        />
      </Field>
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
