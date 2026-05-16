import { useMemo, useState } from 'react'
import { Input } from '@/src/components/ui/input'
import SelectableGrid from '@/src/components/onboarding/SelectableGrid'
import { educationLevels, educationPrograms } from '@/src/lib/catalogues/construction'
import { cn } from '@/src/lib/utils'

export interface Step2State {
  university: string
  education_level: string
  course: number | null
  is_graduate: boolean
  direction_program: string
  gpa: string
}

export const STEP2_INITIAL: Step2State = {
  university: 'ДГТУ',
  education_level: '',
  course: null,
  is_graduate: false,
  direction_program: '',
  gpa: '',
}

export function step2IsValid(s: Step2State): boolean {
  if (s.university.trim().length < 2) return false
  if (!s.education_level) return false
  if (s.course === null) return false
  if (!s.direction_program) return false
  const gpa = s.gpa.trim()
  if (gpa === '') return false
  const n = Number(gpa)
  if (Number.isNaN(n) || n < 0 || n > 5) return false
  return true
}

const COURSES_BY_LEVEL: Record<string, readonly number[]> = {
  bachelor: [2, 3, 4],
  specialist: [2, 3, 4, 5],
  master: [1, 2],
}

const GRADUATE_COURSE_BY_LEVEL: Record<string, number> = {
  bachelor: 4,
  specialist: 5,
  master: 2,
}

interface Props {
  value: Step2State
  onChange: (next: Step2State) => void
}

export default function Step2Education({ value, onChange }: Props) {
  const [directionQuery, setDirectionQuery] = useState('')

  const set = <K extends keyof Step2State>(key: K, v: Step2State[K]) =>
    onChange({ ...value, [key]: v })

  const onLevelChange = (slug: string) => {
    onChange({
      ...value,
      education_level: slug,
      course: null,
      is_graduate: false,
      direction_program: '',
    })
    setDirectionQuery('')
  }

  const onCourseSelect = (n: number) => {
    onChange({ ...value, course: n, is_graduate: false, direction_program: '' })
    setDirectionQuery('')
  }

  const onGraduateSelect = () => {
    if (!value.education_level) return
    onChange({
      ...value,
      course: GRADUATE_COURSE_BY_LEVEL[value.education_level] ?? null,
      is_graduate: true,
      direction_program: '',
    })
    setDirectionQuery('')
  }

  const courses = value.education_level ? (COURSES_BY_LEVEL[value.education_level] ?? []) : []

  const directionOptions = useMemo(() => {
    if (!value.education_level) return []
    const all = educationPrograms.filter(p => p.level === value.education_level)
    const q = directionQuery.trim().toLowerCase()
    if (!q) return all
    return all.filter(p => p.label.toLowerCase().includes(q))
  }, [value.education_level, directionQuery])

  return (
    <div className="space-y-4">
      <Field label="Вуз *">
        <Input value={value.university} onChange={e => set('university', e.target.value)} />
      </Field>

      <Field label="Уровень образования *">
        <SelectableGrid
          options={educationLevels}
          selected={value.education_level || null}
          onSelect={onLevelChange}
          columns={3}
        />
      </Field>

      {value.education_level && (
        <Field label="Курс *">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {courses.map(c => (
              <CourseButton
                key={c}
                label={`${c} курс`}
                selected={!value.is_graduate && value.course === c}
                onClick={() => onCourseSelect(c)}
              />
            ))}
            <CourseButton
              label="Выпускник"
              selected={value.is_graduate}
              onClick={onGraduateSelect}
            />
          </div>
        </Field>
      )}

      {value.education_level && value.course !== null && (
        <Field label="Направление подготовки *">
          <DirectionPicker
            options={directionOptions}
            selected={value.direction_program}
            onSelect={slug => set('direction_program', slug)}
            query={directionQuery}
            onQueryChange={setDirectionQuery}
          />
        </Field>
      )}

      <Field label="Средний балл (за последний семестр, 0–5) *">
        <Input
          type="number"
          step="0.1"
          min="0"
          max="5"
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

interface CourseButtonProps {
  label: string
  selected: boolean
  onClick: () => void
}

function CourseButton({ label, selected, onClick }: CourseButtonProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        'p-3 rounded-xl border-2 text-sm font-medium transition-all text-left',
        selected ? 'border-primary bg-primary/5' : 'border-transparent bg-muted/50 hover:bg-muted',
      )}
    >
      {label}
    </button>
  )
}

interface DirectionOption {
  slug: string
  label: string
}

interface DirectionPickerProps {
  options: readonly DirectionOption[]
  selected: string
  onSelect: (slug: string) => void
  query: string
  onQueryChange: (q: string) => void
}

function DirectionPicker({ options, selected, onSelect, query, onQueryChange }: DirectionPickerProps) {
  const selectedOption = options.find(o => o.slug === selected)
  return (
    <div className="space-y-2">
      <Input
        type="search"
        placeholder="Поиск по направлению…"
        value={query}
        onChange={e => onQueryChange(e.target.value)}
      />
      {selectedOption && (
        <div className="text-xs text-muted-foreground">
          Выбрано: <span className="text-foreground font-medium">{selectedOption.label}</span>
        </div>
      )}
      <div className="max-h-72 overflow-y-auto rounded-xl border border-border/60 divide-y divide-border/40">
        {options.length === 0 ? (
          <div className="p-3 text-sm text-muted-foreground">Ничего не найдено</div>
        ) : (
          options.map(o => (
            <button
              key={o.slug}
              type="button"
              onClick={() => onSelect(o.slug)}
              className={cn(
                'w-full text-left p-3 text-sm transition-colors',
                selected === o.slug ? 'bg-primary/10 font-medium' : 'hover:bg-muted/60',
              )}
            >
              {o.label}
            </button>
          ))
        )}
      </div>
    </div>
  )
}
