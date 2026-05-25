import { useEffect, useState } from 'react'
import { Star, Trophy, Clock, ShieldAlert } from 'lucide-react'
import { reputationApi, ReputationInfo } from '@/src/lib/adminSideJobApi'
import { cn } from '@/src/lib/utils'

interface Props {
  userId: string
  variant?: 'compact' | 'full'
  className?: string
}


function pct(value: number | null): string {
  if (value == null) return '—'
  return `${Math.round(value * 100)}%`
}


function StarRow({ avg, total }: { avg: number | null; total: number }) {
  if (!total || avg == null) {
    return <span className="text-xs text-muted-foreground">Нет оценок</span>
  }
  return (
    <span className="inline-flex items-center gap-1 text-xs">
      <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
      <span className="font-medium">{avg.toFixed(1)}</span>
      <span className="text-muted-foreground">({total})</span>
    </span>
  )
}


function MetricChip({ icon: Icon, label, value, tone }: {
  icon: typeof Trophy; label: string; value: string; tone: string
}) {
  return (
    <div className="rounded-md bg-muted/40 px-2 py-1 text-[11px] flex items-center gap-1.5">
      <Icon className={cn('w-3 h-3', tone)} />
      <span className="text-muted-foreground">{label}</span>
      <span className="font-medium ml-auto">{value}</span>
    </div>
  )
}


export default function ReputationBadge({ userId, variant = 'compact', className }: Props) {
  const [info, setInfo] = useState<ReputationInfo | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!userId) return
    reputationApi.get(userId)
      .then(setInfo)
      .catch(() => null)
      .finally(() => setLoading(false))
  }, [userId])

  if (loading && !info) {
    return (
      <div className={cn('rounded-lg border bg-card p-3 animate-pulse', className)}>
        <div className="h-3 w-20 bg-muted rounded mb-2" />
        <div className="grid grid-cols-2 gap-1.5">
          <div className="h-5 bg-muted/60 rounded-md" />
          <div className="h-5 bg-muted/60 rounded-md" />
          <div className="h-5 bg-muted/60 rounded-md" />
          <div className="h-5 bg-muted/60 rounded-md" />
        </div>
      </div>
    )
  }
  if (!info) return null

  if (variant === 'compact') {
    return (
      <span className={cn('inline-flex items-center gap-1', className)}>
        <StarRow avg={info.avg_score} total={info.total_ratings} />
      </span>
    )
  }

  return (
    <div className={cn('rounded-lg border bg-card p-3 space-y-2', className)}>
      <StarRow avg={info.avg_score} total={info.total_ratings} />
      <div className="grid grid-cols-2 gap-1.5">
        <MetricChip icon={Trophy} label="Победы" value={pct(info.winner_rate)} tone="text-amber-600" />
        <MetricChip icon={Clock} label="В срок" value={pct(info.on_time_rate)} tone="text-emerald-600" />
        <MetricChip
          icon={ShieldAlert} label="Споры" value={pct(info.dispute_lost_rate)}
          tone={info.dispute_lost_rate > 0.1 ? 'text-red-600 dark:text-amber-400' : 'text-muted-foreground'}
        />
        <MetricChip icon={Star} label="Закрыто" value={String(info.closed_count)} tone="text-muted-foreground" />
      </div>
    </div>
  )
}
