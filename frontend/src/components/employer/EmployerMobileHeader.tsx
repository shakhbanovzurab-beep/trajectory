import { useState, useEffect } from 'react'
import { Bell, Sun, Moon, X, Menu as MenuIcon } from 'lucide-react'
import { useAppStore } from '@/src/lib/store'
import { api } from '@/src/lib/api'
import Logo from '@/src/components/layout/Logo'
import { Button } from '@/src/components/ui/button'
import {
  Popover, PopoverContent, PopoverTrigger,
} from '@/src/components/ui/popover'
import { cn } from '@/src/lib/utils'

const NOTIF_READ_KEY = 'trajectory-employer-read-notifs'
const VIEWED_REC_KEY = 'trajectory-viewed-rec-ids'

function getStored(key: string): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(key) ?? '[]')) } catch { return new Set() }
}

/* ── Notification Bell ──────────────────────────────────────── */

interface NotifItem { id: string; type: string; title: string; description: string; time: string }

function MobileNotifBell({ ru }: { ru: boolean }) {
  const { user } = useAppStore()
  const [open, setOpen] = useState(false)
  const [notifs, setNotifs] = useState<NotifItem[]>([])
  const [readIds, setReadIds] = useState<Set<string>>(() => getStored(NOTIF_READ_KEY))
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(new Set())

  useEffect(() => {
    if (!user) return
    const viewed = [...getStored(VIEWED_REC_KEY)]
    api.getNotifications(viewed).then(setNotifs).catch(() => {})
  }, [user])

  const visible = notifs.filter(n => !dismissedIds.has(n.id))
  const unread = visible.filter(n => !readIds.has(n.id)).length

  const markRead = (id: string) => {
    const next = new Set(readIds); next.add(id); setReadIds(next)
    localStorage.setItem(NOTIF_READ_KEY, JSON.stringify([...next]))
  }
  const dismiss = (e: React.MouseEvent, id: string) => {
    e.stopPropagation()
    setDismissedIds(s => { const next = new Set(s); next.add(id); return next })
  }
  const markAll = () => {
    const next = new Set([...readIds, ...visible.map(n => n.id)]); setReadIds(next)
    localStorage.setItem(NOTIF_READ_KEY, JSON.stringify([...next]))
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" className="relative shrink-0">
          <Bell className="size-5" />
          {unread > 0 && (
            <span className="absolute top-1 right-1 size-4 bg-destructive dark:bg-yellow-400 text-destructive-foreground dark:text-black text-[10px] font-bold rounded-full flex items-center justify-center">
              {unread > 9 ? '9+' : unread}
            </span>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-[min(320px,calc(100vw-2rem))] p-0" align="end">
        <div className="flex items-center justify-between px-4 py-3 border-b">
          <h3 className="font-semibold text-sm">{ru ? 'Уведомления' : 'Notifications'}</h3>
          {unread > 0 && (
            <button type="button" onClick={markAll} className="text-xs text-primary hover:underline">{ru ? 'Прочитать все' : 'Mark all read'}</button>
          )}
        </div>
        <div className="max-h-[340px] overflow-y-auto">
          {visible.length === 0
            ? <div className="p-6 text-center text-sm text-muted-foreground">{ru ? 'Нет уведомлений' : 'No notifications'}</div>
            : visible.map(n => {
              const isRead = readIds.has(n.id)
              return (
                <div key={n.id} className={cn('px-4 py-3 flex gap-3 border-b last:border-b-0 hover:bg-accent relative group', !isRead && 'bg-primary/5')}>
                  <button type="button" aria-label={n.title} onClick={() => markRead(n.id)} className="absolute inset-0 cursor-pointer" />
                  <div className={cn('size-8 rounded-full flex items-center justify-center shrink-0 mt-0.5', !isRead ? 'bg-primary/10 text-primary' : 'bg-muted text-muted-foreground')}><Bell className="size-4" /></div>
                  <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-1.5"><span className={cn('text-sm', !isRead && 'font-semibold')}>{n.title}</span>{!isRead && <span className="size-2 bg-primary rounded-full shrink-0" />}</div>
                    <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{n.description}</p>
                  </div>
                  <button type="button" aria-label="Скрыть" onClick={e => dismiss(e, n.id)} className="absolute top-2 right-2 z-10 size-5 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-muted-foreground/10 text-muted-foreground"><X className="size-3" /></button>
                </div>
              )
            })
          }
        </div>
      </PopoverContent>
    </Popover>
  )
}

/* ── Mobile Header (mirrors the student MobileTopBar) ────────── */

export default function EmployerMobileHeader({ onMenuToggle }: { onMenuToggle?: () => void }) {
  const { theme, setTheme, language } = useAppStore()
  const ru = language === 'ru'
  return (
    <header className="lg:hidden sticky top-0 z-40 bg-card/95 backdrop-blur-md border-b border-border h-14 flex items-center gap-2 px-4">
      <button
        type="button"
        onClick={onMenuToggle}
        className="shrink-0 -ml-1 p-2 rounded-lg hover:bg-muted transition-colors"
        aria-label={ru ? 'Меню' : 'Menu'}
      >
        <MenuIcon className="size-5" />
      </button>
      <Logo className="h-6 shrink-0" />
      <div className="flex-1" />
      <MobileNotifBell ru={ru} />
      <button
        type="button"
        onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        className="shrink-0 p-2 rounded-lg hover:bg-muted transition-colors"
        aria-label={ru ? 'Тема' : 'Theme'}
      >
        {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
      </button>
    </header>
  )
}
