import { Input } from '@/src/components/ui/input'
import { Checkbox } from '@/src/components/ui/checkbox'
import SelectableGrid from '@/src/components/onboarding/SelectableGrid'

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
  return (
    s.hr_contact.full_name.trim().length >= 2 &&
    /\S+@\S+\.\S+/.test(s.hr_contact.email) &&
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
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
      <Input placeholder="ФИО" value={value.full_name} onChange={e => set('full_name', e.target.value)} />
      <Input type="email" placeholder="Email" value={value.email} onChange={e => set('email', e.target.value)} />
      <Input placeholder="Телефон" value={value.phone} onChange={e => set('phone', e.target.value)} />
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
