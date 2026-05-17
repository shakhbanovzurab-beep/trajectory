import { Input } from '@/src/components/ui/input'
import { Checkbox } from '@/src/components/ui/checkbox'
import SelectableGrid from '@/src/components/onboarding/SelectableGrid'
import { cn } from '@/src/lib/utils'

function formatPhone(raw: string): string {
  let digits = raw.replace(/\D/g, '')
  if (!digits) return ''
  if (digits.startsWith('8')) digits = '7' + digits.slice(1)
  if (!digits.startsWith('7')) digits = '7' + digits
  digits = digits.slice(0, 11)

  const local = digits.slice(1)
  let out = '+7'
  if (local.length > 0) out += ' (' + local.slice(0, 3)
  if (local.length >= 3) out += ')'
  if (local.length > 3) out += ' ' + local.slice(3, 6)
  if (local.length > 6) out += '-' + local.slice(6, 8)
  if (local.length > 8) out += '-' + local.slice(8, 10)
  return out
}

function isEmailValid(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email.trim())
}

export interface ContactBlock {
  full_name: string
  email: string
  phone: string
  telegram: string
}

export interface EmployerStep2State {
  hr_contact: ContactBlock
  decision_maker_contact: ContactBlock
  decision_maker_role: string | null
  consent_university_verification: boolean
}

const EMPTY_CONTACT: ContactBlock = { full_name: '', email: '', phone: '', telegram: '' }

export const EMP2_INITIAL: EmployerStep2State = {
  hr_contact: { ...EMPTY_CONTACT },
  decision_maker_contact: { ...EMPTY_CONTACT },
  decision_maker_role: null,
  consent_university_verification: false,
}

export function emp2IsValid(s: EmployerStep2State): boolean {
  const dmEmail = s.decision_maker_contact.email.trim()
  return (
    s.hr_contact.full_name.trim().length >= 2 &&
    isEmailValid(s.hr_contact.email) &&
    (!dmEmail || isEmailValid(dmEmail)) &&
    !!s.decision_maker_role &&
    s.consent_university_verification
  )
}

const ROLES = [
  { slug: 'hr', label: 'HR' },
  { slug: 'head_of_department', label: 'Руководитель направления' },
  { slug: 'owner', label: 'Собственник' },
] as const

interface Props {
  value: EmployerStep2State
  onChange: (next: EmployerStep2State) => void
}

export default function EmployerStep2Contacts({ value, onChange }: Props) {
  const setContact = (key: 'hr_contact' | 'decision_maker_contact', cb: ContactBlock) =>
    onChange({ ...value, [key]: cb })

  return (
    <div className="space-y-6">
      <Block label="Ответственный за стажировки (HR / координатор) *">
        <ContactInputs value={value.hr_contact} onChange={cb => setContact('hr_contact', cb)} />
      </Block>
      <Block label="Дополнительный контакт принимающего решение">
        <ContactInputs
          value={value.decision_maker_contact}
          onChange={cb => setContact('decision_maker_contact', cb)}
        />
      </Block>
      <Block label="Кто принимает финальное решение по кандидату *">
        <SelectableGrid
          options={ROLES}
          selected={value.decision_maker_role}
          onSelect={s => onChange({ ...value, decision_maker_role: s })}
          columns={3}
        />
      </Block>
      <label className="flex items-start gap-2 text-sm">
        <Checkbox
          checked={value.consent_university_verification}
          onCheckedChange={v =>
            onChange({ ...value, consent_university_verification: !!v })
          }
        />
        <span>
          Согласен на верификацию профиля компании Школой Икс ДГТУ
        </span>
      </label>
    </div>
  )
}

function ContactInputs({ value, onChange }: { value: ContactBlock; onChange: (cb: ContactBlock) => void }) {
  const set = <K extends keyof ContactBlock>(key: K, v: ContactBlock[K]) =>
    onChange({ ...value, [key]: v })
  const emailInvalid = !!value.email.trim() && !isEmailValid(value.email)
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <Input placeholder="ФИО" value={value.full_name} onChange={e => set('full_name', e.target.value)} />
      <Input
        type="email"
        placeholder="Email"
        value={value.email}
        onChange={e => set('email', e.target.value)}
        aria-invalid={emailInvalid}
        className={cn(emailInvalid && 'border-destructive focus-visible:ring-destructive')}
      />
      <Input
        placeholder="+7 (999) 999-99-99"
        inputMode="tel"
        value={value.phone}
        onChange={e => set('phone', formatPhone(e.target.value))}
      />
      <Input placeholder="Telegram" value={value.telegram} onChange={e => set('telegram', e.target.value)} />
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
