import { useState, useEffect, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  Bell, Sun, Moon, Search, Briefcase, Users, X, User, Building2, Settings as SettingsIcon, LogOut,
} from 'lucide-react'
import { useAppStore } from '@/src/lib/store'
import { api } from '@/src/lib/api'
import { employerApi } from '@/src/lib/employerApi'
import Logo from '@/src/components/layout/Logo'
import { Button } from '@/src/components/ui/button'
import {
  Popover, PopoverContent, PopoverTrigger,
} from '@/src/components/ui/popover'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem,
  DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/src/components/ui/dropdown-menu'
import { Avatar, AvatarFallback, AvatarImage } from '@/src/components/ui/avatar'
import { cn } from '@/src/lib/utils'

const NOTIF_READ_KEY = 'trajectory-employer-read-notifs'
const VIEWED_REC_KEY = 'trajectory-viewed-rec-ids'

function getStored(key: string): Set<string> {
  try { return new Set(JSON.parse(localStorage.getItem(key) ?? '[]')) } catch { return new Set() }
}

type SearchRes = { vacancies: { id: string; title: string; company: string; archived: boolean }[]; candidates: { id: string; name: string; job_title: string | null; avatar_url: string | null }[] }

/* ── Search Bar ─────────────────────────────────────────────── */

function MobileSearchBar({ ru }: { ru: boolean }) {
  const navigate = useNavigate()
  const [st, setSt] = useState({ query: '', results: null as SearchRes | null, loading: false, open: false })
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const dropRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const { query, results, loading, open } = st

  const setQuery = (q: string) => setSt(s => ({
    ...s, query: q,
    ...(q.length < 2 ? { results: null, open: false } : { loading: true, open: true }),
  }))

  // react-doctor-disable-next-line react-doctor/no-cascading-set-state
  useEffect(() => {
    if (query.length < 2) return
    timerRef.current && clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => {
      employerApi.globalSearch(query)
        .then(r => setSt(s => ({ ...s, results: r, loading: false })))
        .catch(() => setSt(s => ({ ...s, loading: false })))
    }, 300)
    return () => { timerRef.current && clearTimeout(timerRef.current) }
  }, [query])

  useEffect(() => {
    if (!open) return
    const h = (e: MouseEvent) => {
      if (!dropRef.current?.contains(e.target as Node) && !inputRef.current?.contains(e.target as Node)) {
        setSt(s => ({ ...s, open: false }))
      }
    }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [open])

  const go = (path: string) => { navigate(path); setSt({ query: '', results: null, loading: false, open: false }) }
  const total = results ? results.vacancies.length + results.candidates.length : 0

  return (
    <div className="relative flex-1">
      <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground pointer-events-none" />
      <input aria-label="Поиск"
        ref={inputRef}
        value={query}
        onChange={e => setQuery(e.target.value)}
        onFocus={() => query.length >= 2 && results && setSt(s => ({ ...s, open: true }))}
        onKeyDown={e => { if (e.key === 'Escape') setSt(s => ({ ...s, open: false })); if (e.key === 'Enter' && query.trim()) go(`/employer/vacancies?search=${encodeURIComponent(query.trim())}`) }}
        placeholder={ru ? 'Поиск' : 'Search'}
        className="w-full h-9 pl-9 pr-3 text-sm rounded-md bg-muted/50 border-none outline-none focus:ring-1 focus:ring-ring transition-shadow"
      />
      {loading && <div className="absolute right-2.5 top-2.5 size-4 border-2 border-muted-foreground/30 border-t-muted-foreground rounded-full animate-spin" />}
      {open && (
        <div ref={dropRef} className="absolute top-full left-0 right-0 mt-1 bg-popover border rounded-xl shadow-2xl z-[60] max-h-[60vh] overflow-y-auto">
          {loading && !results && <div className="p-4 text-center text-sm text-muted-foreground">{ru ? 'Поиск...' : 'Searching...'}</div>}
          {results && total === 0 && <div className="p-4 text-center text-sm text-muted-foreground">{ru ? 'Ничего не найдено' : 'No results found'}</div>}
          {results && total > 0 && (
            <>
              {results.vacancies.map(v => (
                <button type="button" key={v.id} onClick={() => go(`/employer/vacancies?search=${encodeURIComponent(v.title)}`)} className="w-full text-left px-3 py-2.5 flex items-center gap-3 hover:bg-accent transition-colors">
                  <Briefcase className="size-4 text-blue-500 shrink-0" />
                  <div className="min-w-0"><p className="text-sm font-medium truncate">{v.title}</p><p className="text-xs text-muted-foreground truncate">{v.company}</p></div>
                </button>
              ))}
              {results.candidates.length > 0 && (
                <>
                  <div className="px-3 py-1.5 text-[10px] font-semibold uppercase tracking-wider text-muted-foreground border-t flex items-center gap-1.5"><Users className="size-3" />{ru ? 'Кандидаты' : 'Candidates'}</div>
                  {results.candidates.map(c => (
                    <button type="button" key={c.id} onClick={() => go(`/employer/candidates?search=${encodeURIComponent(c.name)}`)} className="w-full text-left px-3 py-2.5 flex items-center gap-3 hover:bg-accent transition-colors">
                      <div className="size-7 rounded-full bg-purple-500/10 text-purple-500 flex items-center justify-center text-[10px] font-bold shrink-0">{c.name.slice(0, 1).toUpperCase()}</div>
                      <div className="min-w-0"><p className="text-sm font-medium truncate">{c.name}</p>{c.job_title && <p className="text-xs text-muted-foreground truncate">{c.job_title}</p>}</div>
                    </button>
                  ))}
                </>
              )}
              <button type="button" onClick={() => go(`/employer/vacancies?search=${encodeURIComponent(query)}`)} className="w-full px-3 py-2.5 text-sm text-primary hover:bg-accent border-t text-center font-medium">
                {ru ? `Все вакансии по «${query}»` : `All vacancies for "${query}"`}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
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

/* ── Mobile Header ──────────────────────────────────────────── */

function MobileAvatarMenu({ ru }: { ru: boolean }) {
  const navigate = useNavigate()
  const { user, logout } = useAppStore()
  const initials = user?.name
    ? user.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
    : '??'
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" className="relative size-8 rounded-full shrink-0">
          <Avatar className="size-8">
            {user?.avatar_url && <AvatarImage src={user.avatar_url} />}
            <AvatarFallback>{initials}</AvatarFallback>
          </Avatar>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent className="w-[min(224px,calc(100vw-2rem))]" align="end" forceMount>
        <DropdownMenuLabel className="font-normal">
          <div className="flex flex-col gap-y-1">
            <p className="text-sm font-medium leading-none">{user?.name || ''}</p>
            <p className="text-xs leading-none text-muted-foreground">{user?.email || ''}</p>
          </div>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link to="/employer/profile" className="flex items-center w-full">
            <User className="mr-2 size-4" />
            <span>{ru ? 'Профиль' : 'Profile'}</span>
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/employer/company" className="flex items-center w-full">
            <Building2 className="mr-2 size-4" />
            <span>{ru ? 'Компания' : 'Company'}</span>
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem asChild>
          <Link to="/employer/settings" className="flex items-center w-full">
            <SettingsIcon className="mr-2 size-4" />
            <span>{ru ? 'Настройки' : 'Settings'}</span>
          </Link>
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem
          className="text-destructive dark:text-yellow-400"
          onClick={() => { logout(); navigate('/login') }}
        >
          <LogOut className="mr-2 size-4" />
          <span>{ru ? 'Выйти' : 'Log out'}</span>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}

export default function EmployerMobileHeader() {
  const { theme, setTheme, language } = useAppStore()
  const ru = language === 'ru'
  return (
    <header className="lg:hidden sticky top-0 z-40 bg-card/95 backdrop-blur border-b h-14 flex items-center gap-2 px-3">
      <Logo icon className="size-7 shrink-0" />
      <MobileSearchBar ru={ru} />
      <Button variant="ghost" size="icon" className="shrink-0" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
        {theme === 'dark' ? <Sun className="size-4" /> : <Moon className="size-4" />}
      </Button>
      <MobileNotifBell ru={ru} />
      <MobileAvatarMenu ru={ru} />
    </header>
  )
}
