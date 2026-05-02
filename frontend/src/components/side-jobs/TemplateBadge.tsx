import { Camera, Compass, FileSpreadsheet, MapPin, PencilRuler } from 'lucide-react'
import { SideJobTemplate } from '@/src/lib/sideJobApi'
import { cn } from '@/src/lib/utils'

interface TemplateMeta {
  label: string
  Icon: typeof PencilRuler
  hint: string
}

export const TEMPLATES: Record<SideJobTemplate, TemplateMeta> = {
  drawing: { label: 'Чертёж', Icon: PencilRuler, hint: 'AutoCAD/PDF, готовый чертёж' },
  calculation: { label: 'Расчёт', Icon: FileSpreadsheet, hint: 'Excel/PDF, расчёт + описание' },
  fieldwork: { label: 'Выезд', Icon: MapPin, hint: 'Фото с гео + EXIF' },
  photo_report: { label: 'Фото-отчёт', Icon: Camera, hint: 'Не менее 5 фото с EXIF' },
  general: { label: 'Общая задача', Icon: Compass, hint: 'Произвольный формат сдачи' },
}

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
      <div className={cn('flex items-start gap-3 rounded-lg border p-3', className)}>
        <Icon className="w-5 h-5 mt-0.5 text-primary" />
        <div className="space-y-0.5">
          <p className="text-sm font-medium">{meta.label}</p>
          <p className="text-xs text-muted-foreground">{meta.hint}</p>
        </div>
      </div>
    )
  }

  return (
    <span
      className={cn(
        'inline-flex items-center gap-1 rounded-full border bg-background px-2 py-0.5 text-[11px] text-muted-foreground',
        className,
      )}
    >
      <Icon className="w-3 h-3" />
      {meta.label}
    </span>
  )
}
