import { CalendarDays, Clock } from 'lucide-react'
import { InternshipPeriod } from '@/src/lib/internshipsApi'

interface Props {
  period: InternshipPeriod | null
}

function formatDate(iso: string): string {
  return new Date(iso).toLocaleDateString('ru', {
    day: '2-digit',
    month: 'long',
    year: 'numeric',
  })
}

function daysUntil(iso: string): number {
  const ms = new Date(iso).getTime() - Date.now()
  return Math.ceil(ms / (24 * 3600 * 1000))
}

export default function PeriodBanner({ period }: Props) {
  if (!period) {
    return (
      <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
        Сейчас нет активного периода стажировок. Дождитесь объявления администратора.
      </div>
    )
  }
  const days = daysUntil(period.starts_at)
  const status = days > 0 ? `до старта ${days} дн.` : 'идёт сейчас'
  return (
    <div className="rounded-lg border bg-muted/30 p-4 flex flex-col gap-1">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <CalendarDays className="w-4 h-4" />
        {period.name}
      </div>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Clock className="w-3.5 h-3.5" />
        {formatDate(period.starts_at)} — {formatDate(period.ends_at)} · {status}
      </div>
    </div>
  )
}
