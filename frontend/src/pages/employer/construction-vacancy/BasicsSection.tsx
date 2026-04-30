import { Input } from '@/src/components/ui/input'
import SelectableGrid from '@/src/components/onboarding/SelectableGrid'
import MultiSelectGrid from '@/src/components/onboarding/MultiSelectGrid'
import { positionTypes, objectTypes, workFormats } from '@/src/lib/catalogues/construction'

export interface BasicsState {
  title: string
  company: string
  description: string
  position_type: string | null
  object_types: string[]
  work_format: string[]
}

export const BASICS_INITIAL: BasicsState = {
  title: '',
  company: '',
  description: '',
  position_type: null,
  object_types: [],
  work_format: [],
}

export function basicsIsValid(s: BasicsState): boolean {
  return (
    s.title.trim().length >= 2 &&
    s.company.trim().length >= 1 &&
    s.description.trim().length >= 10 &&
    !!s.position_type &&
    s.work_format.length > 0
  )
}

const POS_OPTIONS = positionTypes
const OBJ_OPTIONS = objectTypes
const FMT_OPTIONS = workFormats

interface Props {
  value: BasicsState
  onChange: (next: BasicsState) => void
}

export default function BasicsSection({ value, onChange }: Props) {
  const set = <K extends keyof BasicsState>(key: K, v: BasicsState[K]) =>
    onChange({ ...value, [key]: v })

  const toggle = (key: 'object_types' | 'work_format', slug: string) => {
    const cur = value[key]
    set(key, cur.includes(slug) ? cur.filter(x => x !== slug) : [...cur, slug])
  }

  return (
    <div className="space-y-5">
      <Field label="Название позиции *">
        <Input value={value.title} onChange={e => set('title', e.target.value)} />
      </Field>
      <Field label="Компания (отображается в карточке) *">
        <Input value={value.company} onChange={e => set('company', e.target.value)} />
      </Field>
      <Field label="Тип позиции *">
        <SelectableGrid
          options={POS_OPTIONS}
          selected={value.position_type}
          onSelect={s => set('position_type', s)}
          columns={2}
        />
      </Field>
      <Field label="Описание задач *">
        <textarea
          value={value.description}
          onChange={e => set('description', e.target.value)}
          rows={6}
          maxLength={3000}
          className="w-full p-3 rounded-md border border-input bg-background text-sm"
        />
      </Field>
      <Field label="Типы объектов">
        <MultiSelectGrid
          options={OBJ_OPTIONS}
          selected={value.object_types}
          onToggle={s => toggle('object_types', s)}
          columns={2}
        />
      </Field>
      <Field label="Формат работы *">
        <MultiSelectGrid
          options={FMT_OPTIONS}
          selected={value.work_format}
          onToggle={s => toggle('work_format', s)}
          columns={2}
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
