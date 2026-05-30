import { useState, useCallback, useEffect, useRef, type KeyboardEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { formatDistanceToNow } from 'date-fns'
import { ru } from 'date-fns/locale'
import {
  Bell, Sun, Moon, LogOut, Check, X,
  User, Building2, Settings as SettingsIcon,
  Briefcase, TrendingUp, Sparkles, Target, Trophy, Star,
  Search, Users,
} from 'lucide-react'
import { useAppStore } from '@/src/lib/store'
import { api } from '@/src/lib/api'
import { employerApi } from '@/src/lib/employerApi'
import { Button } from '@/src/components/ui/button'
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@/src/components/ui/dropdown-menu'
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/src/components/ui/popover'
import { Avatar, AvatarFallback, AvatarImage } from '@/src/components/ui/avatar'
import { cn } from '@/src/lib/utils'
import GlobalAudioPlayer from '@/src/components/audio/GlobalAudioPlayer'

const READ_KEY = 'trajectory-employer-read-notifs'
const DISMISSED_KEY = 'trajectory-employer-dismissed-notifs'
const VIEWED_REC_KEY = 'trajectory-viewed-rec-ids'

const ICON_MAP: Record<string, typeof Briefcase> = {
  vacancies: Briefcase,
  salary: TrendingUp,
  skill: Sparkles,
  direction: Target,
  milestone: Trophy,
  recommendation: Star,
}

function getStoredSet(key: string): Set<string> {
  try {
    const raw = localStorage.getItem(key)
    return raw ? new Set(JSON.parse(raw)) : new Set()
  } catch { return new Set() }
}

function saveSet(key: string, ids: Set<string>) {
  localStorage.setItem(key, JSON.stringify([...ids]))
}

interface NotifItem {
  id: string
  type: string
  title: string
  description: string
  time: string
  url?: string
}

const IS_MAC = typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)

function EmployerGlobalSearch() {
  const { language } = useAppStore()
  const navigate = useNavigate()
  const ru = language === 'ru'
  const [sr, setSr] = useState({ query: '', results: null as { vacancies: { id: string; title: string; company: string; archived: boolean }[]; candidates: { id: string; name: string; job_title: string | null; avatar_url: string | null }[] } | null, loading: false, open: false, selectedIdx: -1 })
  const inputRef = useRef<HTMLInputElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const abortRef = useRef<AbortController | null>(null)

  const { query, results, loading, open, selectedIdx } = sr
  const setQuery = (q: string) => setSr(s => ({ ...s, query: q, ...(q.length < 2 ? { results: null, open: false } : { loading: true, open: true, selectedIdx: -1 }) }))
  const setOpen = (v: boolean) => setSr(s => ({ ...s, open: v }))
  const setSelectedIdx = (v: number | ((p: number) => number)) => setSr(s => ({ ...s, selectedIdx: typeof v === 'function' ? v(s.selectedIdx) : v }))

  // react-doctor-disable-next-line react-doctor/no-cascading-set-state
  useEffect(() => {
    if (query.length < 2) return
    const t = setTimeout(() => {
      abortRef.current?.abort()
      abortRef.current = new AbortController()
      employerApi.globalSearch(query)
        .then(r => setSr(s => ({ ...s, results: r, loading: false })))
        .catch(() => setSr(s => ({ ...s, loading: false })))
    }, 300)
    return () => clearTimeout(t)
  }, [query])

  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (dropdownRef.current?.contains(e.target as Node) === false && inputRef.current?.contains(e.target as Node) === false) {
        setOpen(false)
      }
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [open])

  // ⌘K / Ctrl+K — focus the global search from anywhere
  useEffect(() => {
    const onKey = (e: globalThis.KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && (e.key === 'k' || e.key === 'K')) {
        e.preventDefault()
        inputRef.current?.focus()
        inputRef.current?.select()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const flatItems: { action: () => void }[] = []
  if (results) {
    results.vacancies.forEach(v => flatItems.push({ action: () => navigate(`/employer/vacancies?search=${encodeURIComponent(v.title)}`) }))
    results.candidates.forEach(c => flatItems.push({ action: () => navigate(`/employer/candidates?search=${encodeURIComponent(c.name)}`) }))
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') { setOpen(false); inputRef.current?.blur(); return }
    if (e.key === 'ArrowDown') { e.preventDefault(); setSelectedIdx(i => Math.min(i + 1, flatItems.length - 1)); return }
    if (e.key === 'ArrowUp') { e.preventDefault(); setSelectedIdx(i => Math.max(i - 1, -1)); return }
    if (e.key === 'Enter') {
      e.preventDefault()
      if (selectedIdx >= 0 && selectedIdx < flatItems.length) {
        flatItems[selectedIdx].action(); setOpen(false); setQuery('')
      } else if (query.trim()) {
        navigate(`/employer/vacancies?search=${encodeURIComponent(query.trim())}`)
        setOpen(false); setQuery('')
      }
    }
  }

  const handleItemClick = (action: () => void) => { action(); setOpen(false); setQuery('') }
  const total = results ? results.vacancies.length + results.candidates.length : 0
  let counter = 0

  return (
    <div className="relative flex-1 max-w-lg">
      <div className="relative">
        <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground pointer-events-none" />
        <input aria-label="Поиск"
          ref={inputRef}
          type="text"
          value={query}
          onChange={e => setQuery(e.target.value)}
          onFocus={() => { if (query.length >= 2 && results) setOpen(true) }}
          onKeyDown={handleKeyDown}
          placeholder={ru ? 'Поиск' : 'Search'}
          className="w-full h-9 pl-9 pr-16 text-sm rounded-md bg-muted/50 border-none outline-none focus:ring-1 focus:ring-ring transition-shadow"
        />
        {loading ? (
          <div className="absolute right-2.5 top-2.5">
            <div className="size-4 border-2 border-muted-foreground/30 border-t-muted-foreground rounded-full animate-spin" />
          </div>
        ) : !query && (
          <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 hidden sm:flex items-center gap-0.5 text-muted-foreground">
            <kbd className="flex h-[22px] min-w-[22px] items-center justify-center rounded-md border border-border bg-background px-1 text-xs font-medium leading-none">{IS_MAC ? '⌘' : 'Ctrl'}</kbd>
            <kbd className="flex h-[22px] min-w-[22px] items-center justify-center rounded-md border border-border bg-background px-1 text-xs font-medium leading-none">K</kbd>
          </span>
        )}
      </div>
      {open && (
        <div ref={dropdownRef} className="absolute top-full left-0 right-0 mt-1 bg-popover border rounded-xl shadow-2xl overflow-hidden z-50 max-h-[70vh] overflow-y-auto">
          {loading && !results && (
            <div className="p-6 text-center text-sm text-muted-foreground">{ru ? 'Поиск...' : 'Searching...'}</div>
          )}
          {results && total === 0 && (
            <div className="p-6 text-center text-sm text-muted-foreground">{ru ? 'Ничего не найдено' : 'No results found'}</div>
          )}
          {results && total > 0 && (
            <>
              {results.vacancies.length > 0 && (
                <div>
                  <div className="px-3 py-2 text-[11px] font-semibold uppercase text-muted-foreground tracking-wider flex items-center gap-1.5">
                    <Briefcase className="size-3.5" />{ru ? 'Вакансии' : 'Vacancies'}
                  </div>
                  {results.vacancies.map(v => {
                    const idx = counter++
                    return (
                      <button type="button" key={v.id} onClick={() => handleItemClick(() => navigate(`/employer/vacancies?search=${encodeURIComponent(v.title)}`))} className={cn('w-full text-left px-3 py-2 flex items-center gap-3 hover:bg-accent transition-colors', selectedIdx === idx && 'bg-accent')}>
                        <div className="size-8 rounded-lg bg-blue-500/10 text-blue-500 flex items-center justify-center shrink-0"><Briefcase className="size-4" /></div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{v.title}</p>
                          <p className="text-xs text-muted-foreground truncate">{v.company}{v.archived ? ` · ${ru ? 'архив' : 'archived'}` : ''}</p>
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}
              {results.candidates.length > 0 && (
                <div>
                  <div className="px-3 py-2 text-[11px] font-semibold uppercase text-muted-foreground tracking-wider flex items-center gap-1.5 border-t">
                    <Users className="size-3.5" />{ru ? 'Кандидаты' : 'Candidates'}
                  </div>
                  {results.candidates.map(c => {
                    const idx = counter++
                    const initials = c.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
                    return (
                      <button type="button" key={c.id} onClick={() => handleItemClick(() => navigate(`/employer/candidates?search=${encodeURIComponent(c.name)}`))} className={cn('w-full text-left px-3 py-2 flex items-center gap-3 hover:bg-accent transition-colors', selectedIdx === idx && 'bg-accent')}>
                        <Avatar className="size-8">
                          {c.avatar_url && <AvatarImage src={c.avatar_url} />}
                          <AvatarFallback className="text-[10px]">{initials}</AvatarFallback>
                        </Avatar>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-medium truncate">{c.name}</p>
                            {c.username && <span className="text-xs text-muted-foreground shrink-0">@{c.username}</span>}
                          </div>
                          {c.job_title && <p className="text-xs text-muted-foreground truncate">{c.job_title}</p>}
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}
              <button type="button" onClick={() => handleItemClick(() => navigate(`/employer/vacancies?search=${encodeURIComponent(query)}`))} className="w-full px-3 py-2.5 text-sm text-primary hover:bg-accent transition-colors border-t text-center font-medium">
                {ru ? `Все вакансии по «${query}»` : `All vacancies for "${query}"`}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}

export default function EmployerNavbar() {
  const { theme, setTheme, language, user, logout } = useAppStore()
  const navigate = useNavigate()
  const [notifications, setNotifications] = useState<NotifItem[]>([])
  const [readIds, setReadIds] = useState<Set<string>>(() => getStoredSet(READ_KEY))
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => getStoredSet(DISMISSED_KEY))
  const [notifOpen, setNotifOpen] = useState(false)

  const t = {
    ru: {
      profile: 'Профиль',
      company: 'Компания',
      settings: 'Настройки',
      logout: 'Выйти',
      notifications: 'Уведомления',
      markAllRead: 'Прочитать все',
      noNotifications: 'Нет уведомлений',
    },
    en: {
      profile: 'Profile',
      company: 'Company',
      settings: 'Settings',
      logout: 'Log out',
      notifications: 'Notifications',
      markAllRead: 'Mark all read',
      noNotifications: 'No notifications',
    },
  }[language]

  useEffect(() => {
    if (!user) return
    const viewedRecs = [...getStoredSet(VIEWED_REC_KEY)]
    api.getNotifications(viewedRecs).then(setNotifications).catch(() => {})
  }, [user])

  const visibleNotifications = notifications.filter(n => !dismissedIds.has(n.id))
  const unreadCount = visibleNotifications.filter(n => !readIds.has(n.id)).length

  const markAllRead = useCallback(() => {
    const all = new Set(readIds)
    visibleNotifications.forEach(n => all.add(n.id))
    setReadIds(all)
    saveSet(READ_KEY, all)
  }, [visibleNotifications, readIds])

  const markRead = useCallback((id: string) => {
    const next = new Set(readIds)
    next.add(id)
    setReadIds(next)
    saveSet(READ_KEY, next)
    const notif = notifications.find(n => n.id === id)
    if (notif?.type === 'recommendation') {
      const viewedRecs = getStoredSet(VIEWED_REC_KEY)
      viewedRecs.add(id)
      saveSet(VIEWED_REC_KEY, viewedRecs)
    }
  }, [readIds, notifications])

  const dismiss = useCallback((e: React.MouseEvent, id: string) => {
    e.stopPropagation()
    const next = new Set(dismissedIds)
    next.add(id)
    setDismissedIds(next)
    saveSet(DISMISSED_KEY, next)
  }, [dismissedIds])

  const initials = user?.name
    ? user.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
    : '??'

  return (
    <header className="hidden lg:flex h-16 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 sticky top-0 z-40 px-6 items-center justify-between gap-4">
      <EmployerGlobalSearch />
      <GlobalAudioPlayer />
      <div className="flex items-center gap-2">
      {/* Dark mode */}
      <Button
        variant="ghost"
        size="icon"
        onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
      >
        {theme === 'dark' ? <Sun className="size-5" /> : <Moon className="size-5" />}
      </Button>

      {/* Notification Bell */}
      <Popover open={notifOpen} onOpenChange={setNotifOpen}>
        <PopoverTrigger asChild>
          <Button variant="ghost" size="icon" className="relative">
            <Bell className="size-5" />
            {unreadCount > 0 && (
              <span className="absolute top-1 right-1 size-4 bg-destructive dark:bg-yellow-400 text-destructive-foreground dark:text-black text-[10px] font-bold rounded-full flex items-center justify-center">
                {unreadCount}
              </span>
            )}
          </Button>
        </PopoverTrigger>
        <PopoverContent className="w-[min(320px,calc(100vw-2rem))] p-0" align="end">
          <div className="flex items-center justify-between px-4 py-3 border-b">
            <h3 className="font-semibold text-sm">{t.notifications}</h3>
            {unreadCount > 0 && (
              <button type="button"
                onClick={markAllRead}
                className="text-xs text-primary hover:underline flex items-center gap-1"
              >
                <Check className="size-3" />
                {t.markAllRead}
              </button>
            )}
          </div>
          <div className="max-h-[400px] overflow-y-auto">
            {visibleNotifications.length === 0 ? (
              <div className="p-6 text-center text-sm text-muted-foreground">{t.noNotifications}</div>
            ) : (
              <div>
                {visibleNotifications.map(notif => {
                  const isRead = readIds.has(notif.id)
                  const Icon = ICON_MAP[notif.type] || Briefcase
                  return (
                    <div
                      key={notif.id}
                      role="button"
                      tabIndex={0}
                      onClick={() => markRead(notif.id)}
                      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); markRead(notif.id) } }}
                      className={cn(
                        "w-full text-left px-4 py-3 flex gap-3 hover:bg-accent transition-colors border-b last:border-b-0 cursor-pointer relative group",
                        !isRead && "bg-primary/5"
                      )}
                    >
                      <div className={cn(
                        "size-8 rounded-full flex items-center justify-center shrink-0 mt-0.5",
                        !isRead ? "bg-primary/10 text-primary" : "bg-muted text-muted-foreground"
                      )}>
                        <Icon className="size-4" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2">
                          <span className={cn("text-sm", !isRead && "font-semibold")}>{notif.title}</span>
                          {!isRead && <span className="size-2 bg-primary rounded-full shrink-0" />}
                        </div>
                        <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{notif.description}</p>
                        <p className="text-[11px] text-muted-foreground/60 mt-1">
                          {formatDistanceToNow(new Date(notif.time), { addSuffix: true, locale: ru })}
                        </p>
                      </div>
                      <button type="button"
                        onClick={(e) => dismiss(e, notif.id)}
                        className="absolute top-2 right-2 size-5 rounded-full flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity hover:bg-muted-foreground/10 text-muted-foreground"
                      >
                        <X className="size-3" />
                      </button>
                    </div>
                  )
                })}
              </div>
            )}
          </div>
        </PopoverContent>
      </Popover>

      {/* Avatar dropdown */}
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <Button variant="ghost" className="relative size-8 rounded-full">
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
              <span>{t.profile}</span>
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/employer/company" className="flex items-center w-full">
              <Building2 className="mr-2 size-4" />
              <span>{t.company}</span>
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/employer/settings" className="flex items-center w-full">
              <SettingsIcon className="mr-2 size-4" />
              <span>{t.settings}</span>
            </Link>
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          <DropdownMenuItem
            className="text-destructive dark:text-yellow-400"
            onClick={() => { logout(); navigate('/login') }}
          >
            <LogOut className="mr-2 size-4" />
            <span>{t.logout}</span>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      </div>
    </header>
  )
}
