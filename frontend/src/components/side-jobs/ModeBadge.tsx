import { Megaphone, Radio, User } from 'lucide-react'
import { SideJobMode } from '@/src/lib/sideJobApi'
import { cn } from '@/src/lib/utils'

const META: Record<SideJobMode, { label: string; Icon: typeof User }> = {
  named: { label: 'Именная', Icon: User },
  open: { label: 'Всем', Icon: Megaphone },
  broadcast: { label: 'Конкурс', Icon: Radio },
}

interface Props {
  mode: SideJobMode
  className?: string
}

export default function ModeBadge({ mode, className }: Props) {
  const meta = META[mode] ?? META.named
  const Icon = meta.Icon
  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground',
        className,
      )}
    >
      <Icon className="w-3 h-3" />
      {meta.label}
    </span>
  )
}
