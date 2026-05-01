import { Input } from '@/src/components/ui/input'
import { Checkbox } from '@/src/components/ui/checkbox'

export interface Step1State {
  full_name: string
  email: string
  phone: string
  telegram: string
  birth_date: string
  consent_data_processing: boolean
}

export const STEP1_INITIAL: Step1State = {
  full_name: '',
  email: '',
  phone: '',
  telegram: '',
  birth_date: '',
  consent_data_processing: false,
}

export function step1IsValid(s: Step1State): boolean {
  return (
    s.full_name.trim().length >= 2 &&
    /\S+@\S+\.\S+/.test(s.email) &&
    s.phone.replace(/\D/g, '').length === 11 &&
    s.consent_data_processing
  )
}

function formatPhone(raw: string): string {
  let digits = raw.replace(/\D/g, '')
  if (digits.startsWith('8')) digits = '7' + digits.slice(1)
  if (!digits.startsWith('7')) digits = '7' + digits
  digits = digits.slice(0, 11)

  const local = digits.slice(1) // 10 digits after country code
  let result = '+7'
  if (local.length > 0) result += ' ' + local.slice(0, 3)
  if (local.length > 3) result += ' ' + local.slice(3, 6)
  if (local.length > 6) result += '-' + local.slice(6, 8)
  if (local.length > 8) result += '-' + local.slice(8, 10)
  return result
}

interface Props {
  value: Step1State
  onChange: (next: Step1State) => void
}

export default function Step1Contacts({ value, onChange }: Props) {
  const set = <K extends keyof Step1State>(key: K, v: Step1State[K]) =>
    onChange({ ...value, [key]: v })

  const handlePhone = (e: React.ChangeEvent<HTMLInputElement>) =>
    set('phone', formatPhone(e.target.value))

  return (
    <div className="space-y-4">
      <Field label="ФИО *">
        <Input value={value.full_name} onChange={e => set('full_name', e.target.value)} />
      </Field>
      <Field label="Email *">
        <Input type="email" value={value.email} onChange={e => set('email', e.target.value)} />
      </Field>
      <Field label="Телефон *">
        <Input
          value={value.phone}
          onChange={handlePhone}
          placeholder="+7 999 999-99-99"
          inputMode="tel"
        />
      </Field>
      <Field label="Telegram">
        <Input value={value.telegram} onChange={e => set('telegram', e.target.value)} placeholder="@username" />
      </Field>
      <Field label="Дата рождения">
        <Input
          type="date"
          value={value.birth_date}
          onChange={e => set('birth_date', e.target.value)}
        />
      </Field>
      <label className="flex items-center gap-2 text-sm">
        <Checkbox
          checked={value.consent_data_processing}
          onCheckedChange={v => set('consent_data_processing', !!v)}
        />
        <span>
          Согласен на обработку персональных данных и показ профиля компаниям-партнёрам
        </span>
      </label>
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
