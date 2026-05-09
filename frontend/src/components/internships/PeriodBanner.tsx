import { CalendarDays, Clock } from 'lucide-react'
import { InternshipPeriod } from '@/src/lib/internshipsApi'
import { useAppStore } from '@/src/lib/store'
import { useTr } from '@/src/lib/internshipsT'

interface Props {
  period: InternshipPeriod | null
}

function daysUntil(iso: string): number {
  const ms = new Date(iso).getTime() - Date.now()
  return Math.ceil(ms / (24 * 3600 * 1000))
}

export default function PeriodBanner({ period }: Props) {
  const t = useTr()
  const lang = useAppStore((s) => s.language)
  const locale = lang === 'ru' ? 'ru' : 'en'
  const fmt = (iso: string) =>
    new Date(iso).toLocaleDateString(locale, {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    })
  if (!period) {
    return (
      <div className="rounded-lg border border-dashed p-4 text-sm text-muted-foreground">
        {t('period_no_active')}
      </div>
    )
  }
  const days = daysUntil(period.starts_at)
  const status =
    days > 0
      ? `${t('period_starts_in')} ${days} ${lang === 'ru' ? 'дн.' : 'days'}`
      : t('period_active')
  return (
    <div className="rounded-lg border bg-muted/30 p-4 flex flex-col gap-1">
      <div className="flex items-center gap-2 text-sm font-semibold">
        <CalendarDays className="w-4 h-4" />
        {period.name}
      </div>
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        <Clock className="w-3.5 h-3.5" />
        {fmt(period.starts_at)} — {fmt(period.ends_at)} · {status}
      </div>
    </div>
  )
}
