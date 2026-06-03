import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/src/components/ui/select'
import type { TrajectoryVersion } from '@/src/lib/trajectoryApi'

interface Props {
  versions: TrajectoryVersion[]
  current: number
  onChange: (version: number) => void
}

function label(v: TrajectoryVersion): string {
  const date = new Date(v.created_at).toLocaleDateString('ru-RU')
  const tag = v.status === 'active' ? 'активна' : v.change_type === 'FULL_REBUILD' ? 'пересборка' : 'правка'
  return `v${v.version} · ${date} · ${tag}`
}

export default function VersionSelector({ versions, current, onChange }: Props) {
  if (versions.length === 0) return null
  return (
    <Select value={String(current)} onValueChange={(v) => onChange(Number(v))}>
      <SelectTrigger className="w-56">
        <SelectValue placeholder="Версия" />
      </SelectTrigger>
      <SelectContent>
        {versions.map((v) => (
          <SelectItem key={v.version} value={String(v.version)}>
            {label(v)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  )
}
