import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, MessageSquare, FileCheck2, Star, RotateCcw, Inbox } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/src/components/ui/popover'
import { SideJobNotif } from '@/src/lib/sideJobApi'
import { useSideJobNotifications } from '@/src/hooks/useSideJobNotifications'

const KIND_META: Record<string, { label: string; icon: typeof Bell }> = {
  chat_message: { label: 'Сообщение в чате', icon: MessageSquare },
  submission_received: { label: 'Сдана работа', icon: FileCheck2 },
  revision_requested: { label: 'Отправлено на доработку', icon: RotateCcw },
  winner_announced: { label: 'Объявлен победитель', icon: Star },
  invitation_accepted: { label: 'Приглашение принято', icon: Inbox },
  invitation_declined: { label: 'Приглашение отклонено', icon: Inbox },
  payout_done: { label: 'Выплата проведена', icon: Star },
  handshake_signed: { label: 'Подписана НЭП', icon: FileCheck2 },
  rating_received: { label: 'Получена оценка', icon: Star },
}

function meta(kind: string) {
  return KIND_META[kind] ?? { label: 'Событие по подработке', icon: Bell }
}

function jobIdOf(link: string | null): string | null {
  if (!link) return null
  const parts = link.replace(/^\//, '').split('/')
  return parts[0] === 'side-jobs' && parts[1] ? parts[1] : null
}

function NotifRow({ n, onPick }: { n: SideJobNotif; onPick: (n: SideJobNotif) => void }) {
  const { label, icon: Icon } = meta(n.kind)
  return (
    <button
      type="button"
      onClick={() => onPick(n)}
      className="w-full text-left flex items-start gap-2.5 px-3 py-2.5 hover:bg-muted/60 transition-colors"
    >
      <span className="mt-0.5 flex size-7 shrink-0 items-center justify-center rounded-lg bg-muted text-muted-foreground">
        <Icon className="size-3.5" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block text-[11px] uppercase tracking-wide text-muted-foreground">{label}</span>
        <span className="block truncate text-sm font-medium text-foreground">{n.title}</span>
        {n.body && <span className="block truncate text-xs text-muted-foreground">{n.body}</span>}
      </span>
    </button>
  )
}

export default function SideJobNotifBell({ basePath }: { basePath: string }) {
  const [open, setOpen] = useState(false)
  const navigate = useNavigate()
  const { summary, markJobRead } = useSideJobNotifications()

  const pick = async (n: SideJobNotif) => {
    setOpen(false)
    const jobId = jobIdOf(n.link_url)
    if (jobId) {
      await markJobRead(jobId)
      navigate(`${basePath}/${jobId}`)
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label="Уведомления по подработкам"
          className="relative inline-flex size-9 items-center justify-center rounded-xl border border-border/70 bg-card hover:bg-muted transition-colors"
        >
          <Bell className="size-4" />
          {summary.total > 0 && (
            <span className="absolute -top-1 -right-1 flex min-w-[18px] h-[18px] items-center justify-center rounded-full bg-red-500 dark:bg-yellow-500 px-1 text-[10px] font-semibold text-white dark:text-black">
              {summary.total > 99 ? '99+' : summary.total}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(360px,calc(100vw-2rem))] p-0" align="end">
        <div className="border-b px-3 py-2.5">
          <p className="text-sm font-semibold">Уведомления по подработкам</p>
        </div>
        {summary.recent.length === 0 ? (
          <div className="px-3 py-8 text-center text-sm text-muted-foreground">
            Новых уведомлений нет
          </div>
        ) : (
          <div className="max-h-[60vh] divide-y divide-border/60 overflow-y-auto">
            {summary.recent.map(n => (
              <NotifRow key={n.id} n={n} onPick={pick} />
            ))}
          </div>
        )}
      </PopoverContent>
    </Popover>
  )
}
