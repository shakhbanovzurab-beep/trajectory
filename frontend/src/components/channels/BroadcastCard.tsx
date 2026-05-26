import { Calendar, Radio } from 'lucide-react'
import { cn } from '@/src/lib/utils'
import { useAppStore } from '@/src/lib/store'
import { OPEN_BROADCAST_EVENT, type BroadcastCardData } from './BroadcastCard.codec'

interface Props {
  data: BroadcastCardData
  isOwn: boolean
}

export default function BroadcastCard({ data, isOwn }: Props) {
  const { language } = useAppStore()
  const ru = language === 'ru'
  const when = new Date(data.scheduled_at)
  const whenText = when.toLocaleString(ru ? 'ru' : 'en', {
    day: '2-digit', month: '2-digit', year: 'numeric',
    hour: '2-digit', minute: '2-digit',
  })
  const isPast = when.getTime() < Date.now()

  const handleJoin = () => {
    window.dispatchEvent(new CustomEvent(OPEN_BROADCAST_EVENT, { detail: data }))
  }

  return (
    <div className={cn(
      'rounded-2xl overflow-hidden w-[280px]',
      isOwn ? 'bg-primary/10' : 'bg-muted',
    )}>
      <div className="px-3 py-2.5 flex items-start gap-2.5">
        <div className="size-9 rounded-full bg-red-500/15 flex items-center justify-center shrink-0">
          <Radio className="size-4 text-red-500" />
        </div>
        <div className="flex-1 min-w-0">
          <p className="text-xs text-muted-foreground mb-0.5">
            {ru ? 'Запланирована трансляция' : 'Scheduled broadcast'}
          </p>
          <p className="text-sm font-semibold truncate">{data.title}</p>
          <p className="text-[11px] text-muted-foreground flex items-center gap-1 mt-0.5">
            <Calendar className="size-3" />
            {whenText}
          </p>
        </div>
      </div>
      <button
        type="button"
        onClick={handleJoin}
        className={cn(
          'w-full py-2 text-sm font-semibold border-t transition-colors',
          isPast
            ? 'text-primary hover:bg-primary/10'
            : 'text-primary hover:bg-primary/10',
        )}
      >
        {ru ? 'Присоединиться' : 'Join'}
      </button>
    </div>
  )
}
