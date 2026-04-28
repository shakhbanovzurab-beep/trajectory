import MultiSelectGrid from '@/src/components/onboarding/MultiSelectGrid'
import SelectableGrid from '@/src/components/onboarding/SelectableGrid'

export interface Step8State {
  notification_channels: string[]
  notification_frequency: string | null
}

export const STEP8_INITIAL: Step8State = {
  notification_channels: [],
  notification_frequency: 'daily',
}

export function step8IsValid(_s: Step8State): boolean {
  return true
}

const CHANNELS = [
  { slug: 'email', label: 'Email' },
  { slug: 'telegram', label: 'Telegram' },
  { slug: 'push', label: 'Push в браузере' },
] as const

const FREQ = [
  { slug: 'instant', label: 'Сразу' },
  { slug: 'daily', label: 'Раз в день' },
  { slug: 'weekly', label: 'Раз в неделю' },
] as const

interface Props {
  value: Step8State
  onChange: (next: Step8State) => void
}

export default function Step8Notifications({ value, onChange }: Props) {
  const toggleChannel = (slug: string) => {
    const cur = value.notification_channels
    const next = cur.includes(slug) ? cur.filter(s => s !== slug) : [...cur, slug]
    onChange({ ...value, notification_channels: next })
  }

  return (
    <div className="space-y-6">
      <Block label="Каналы для уведомлений">
        <MultiSelectGrid
          options={CHANNELS}
          selected={value.notification_channels}
          onToggle={toggleChannel}
          columns={3}
        />
      </Block>
      <Block label="Частота">
        <SelectableGrid
          options={FREQ}
          selected={value.notification_frequency}
          onSelect={s => onChange({ ...value, notification_frequency: s })}
          columns={3}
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
