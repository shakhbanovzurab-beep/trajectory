import { useEffect, useState, useCallback } from 'react'
import { Inbox, Check } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/src/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/src/components/ui/popover'
import { inboxApi, InboxItem } from '@/src/lib/sideJobApi'

const POLL_MS = 30_000
const KIND_LABEL: Record<string, string> = {
  submission_received: 'Поступила работа',
  submission_accepted: 'Работа принята',
  revision_requested: 'Запрошены правки',
  winner_announced: 'Объявлен победитель',
  escrow_held: 'Бюджет заблокирован',
  payout_done: 'Выплата проведена',
  dispute_opened: 'Открыт спор',
  dispute_resolved: 'Спор разрешён',
  status_change: 'Статус обновлён',
}

function timeShort(iso: string): string {
  const d = new Date(iso)
  const diff = (Date.now() - d.getTime()) / 1000
  if (diff < 60) return 'только что'
  if (diff < 3600) return `${Math.floor(diff / 60)} мин`
  if (diff < 86400) return `${Math.floor(diff / 3600)} ч`
  return d.toLocaleDateString('ru')
}

interface RowProps {
  item: InboxItem
  onClick: () => void
}

function Row({ item, onClick }: RowProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`w-full text-left px-4 py-2.5 border-b hover:bg-muted/50 transition-colors ${
        item.is_read ? 'opacity-70' : ''
      }`}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex-1 min-w-0">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">
            {KIND_LABEL[item.kind] ?? item.kind}
          </p>
          <p className="text-sm font-medium leading-snug truncate">{item.title}</p>
          {item.body && <p className="text-xs text-muted-foreground line-clamp-2">{item.body}</p>}
        </div>
        <span className="text-[10px] text-muted-foreground shrink-0">{timeShort(item.created_at)}</span>
      </div>
    </button>
  )
}

export default function InboxBell() {
  const [open, setOpen] = useState(false)
  const [items, setItems] = useState<InboxItem[]>([])
  const [unread, setUnread] = useState(0)
  const navigate = useNavigate()

  const refreshCount = useCallback(async () => {
    try {
      const r = await inboxApi.unreadCount()
      setUnread(r.count)
    } catch { /* ignore — endpoint may be unauth */ }
  }, [])

  const refreshList = useCallback(async () => {
    try {
      setItems(await inboxApi.list(false))
    } catch { /* ignore */ }
  }, [])

  useEffect(() => {
    refreshCount()
    const t = setInterval(refreshCount, POLL_MS)
    return () => clearInterval(t)
  }, [refreshCount])

  const handleOpenChange = (next: boolean) => {
    setOpen(next)
    if (next) refreshList()
  }

  const onItemClick = async (item: InboxItem) => {
    if (!item.is_read) {
      await inboxApi.markRead(item.id).catch(() => null)
      setUnread(u => Math.max(0, u - 1))
      setItems(arr => arr.map(i => i.id === item.id ? { ...i, is_read: true } : i))
    }
    setOpen(false)
    if (item.link_url) navigate(item.link_url)
  }

  const onMarkAll = async () => {
    await inboxApi.markAllRead().catch(() => null)
    setUnread(0)
    setItems(arr => arr.map(i => ({ ...i, is_read: true })))
  }

  return (
    <Popover open={open} onOpenChange={handleOpenChange}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative">
          <Inbox className="h-5 w-5" />
          {unread > 0 && (
            <span className="absolute top-1 right-1 w-4 h-4 bg-destructive dark:bg-yellow-400 text-destructive-foreground dark:text-black text-[10px] font-bold rounded-full flex items-center justify-center">
              {unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(360px,calc(100vw-2rem))] p-0" align="end">
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <h3 className="font-semibold text-sm">События</h3>
          {unread > 0 && (
            <button
              type="button"
              onClick={onMarkAll}
              className="text-xs text-primary hover:underline flex items-center gap-1"
            >
              <Check className="w-3 h-3" />Отметить всё
            </button>
          )}
        </div>
        <div className="max-h-[420px] overflow-y-auto">
          {items.length === 0
            ? <p className="text-sm text-muted-foreground text-center px-4 py-8">Уведомлений пока нет</p>
            : items.map(it => <Row key={it.id} item={it} onClick={() => onItemClick(it)} />)}
        </div>
      </PopoverContent>
    </Popover>
  )
}
