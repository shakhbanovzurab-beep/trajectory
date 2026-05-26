import { SideJobTemplate } from '@/src/lib/sideJobApi'
import { cn } from '@/src/lib/utils'
import { TEMPLATES } from './TemplateBadge.meta'

interface Props {
  template: SideJobTemplate
  variant?: 'pill' | 'card'
  className?: string
}

export default function TemplateBadge({ template, variant = 'pill', className }: Props) {
  const meta = TEMPLATES[template] ?? TEMPLATES.general
  const Icon = meta.Icon

  if (variant === 'card') {
    return (
      <div className={cn('flex items-start gap-3', className)}>
        <span className="flex items-center justify-center size-9 rounded-xl bg-muted/60 text-foreground/70 shrink-0">
          <Icon className="size-4" />
        </span>
        <div className="space-y-0.5 min-w-0">
          <p className="text-sm font-medium leading-tight">{meta.label}</p>
          <p className="text-xs text-muted-foreground">{meta.hint}</p>
        </div>
      </div>
    )
  }

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 text-[11px] text-muted-foreground',
        className,
      )}
    >
      <Icon className="size-3" />
      {meta.label}
    </span>
  )
}
