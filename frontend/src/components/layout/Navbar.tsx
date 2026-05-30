import { useState, useEffect, useCallback, useRef, type KeyboardEvent } from 'react'
import { Search, Bell, Sun, Moon, User, Settings as SettingsIcon, LogOut, Briefcase, TrendingUp, Sparkles, Target, Trophy, Star, Check, X, Hash, MessageCircle, Users, Zap, ShoppingBag } from 'lucide-react'
import { Link, useNavigate } from 'react-router-dom'
import { formatDistanceToNow } from 'date-fns'
import { ru } from 'date-fns/locale'
import { useAppStore } from '@/src/lib/store'
import { api } from '@/src/lib/api'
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
import { cn, safeOpenInNewTab } from '@/src/lib/utils'
import Logo from './Logo'
import GlobalAudioPlayer from '@/src/components/audio/GlobalAudioPlayer'

const READ_STORAGE_KEY = 'trajectory-read-notifications'
const DISMISSED_STORAGE_KEY = 'trajectory-dismissed-notifications'
const VIEWED_REC_STORAGE_KEY = 'trajectory-viewed-rec-ids'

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

type SearchResults = Awaited<ReturnType<typeof api.globalSearch>>

const IS_MAC = typeof navigator !== 'undefined' &&
  /Mac|iPhone|iPad/.test(navigator.platform || navigator.userAgent)

// ---------- Global Search Dropdown ----------
function GlobalSearchDropdown() {
  const { language } = useAppStore()
  const navigate = useNavigate()
  const [sr, setSr] = useState({ query: '', results: null as SearchResults | null, loading: false, open: false, selectedIdx: -1 })
  const inputRef = useRef<HTMLInputElement>(null)
  const dropdownRef = useRef<HTMLDivElement>(null)
  const abortRef = useRef<AbortController | null>(null)

  // Convenience destructure + setters for parts that are changed individually elsewhere
  const { query, results, loading, open, selectedIdx } = sr
  const setQuery = (q: string) => setSr(s => ({
    ...s, query: q,
    ...(q.length < 2 ? { results: null, open: false } : { loading: true, open: true, selectedIdx: -1 }),
  }))
  const setResults = (results: SearchResults | null) => setSr(s => ({ ...s, results }))
  const setOpen = (open: boolean) => setSr(s => ({ ...s, open }))
  const setSelectedIdx = (v: number | ((prev: number) => number)) => setSr(s => ({ ...s, selectedIdx: typeof v === 'function' ? v(s.selectedIdx) : v }))

  // Debounced search
  // react-doctor-disable-next-line react-doctor/no-cascading-set-state
  useEffect(() => {
    if (query.length < 2) return

    const t = setTimeout(() => {
      abortRef.current?.abort()
      const ctrl = new AbortController()
      abortRef.current = ctrl
      api.globalSearch(query)
        .then((r) => {
          if (!ctrl.signal.aborted) {
            setSr(s => ({ ...s, results: r, loading: false }))
          }
        })
        .catch(() => {
          if (!ctrl.signal.aborted) setSr(s => ({ ...s, loading: false }))
        })
    }, 300)

    return () => {
      clearTimeout(t)
    }
  }, [query])

  // Close on click outside
  useEffect(() => {
    if (!open) return
    const handler = (e: MouseEvent) => {
      if (
        dropdownRef.current && !dropdownRef.current.contains(e.target as Node) &&
        inputRef.current && !inputRef.current.contains(e.target as Node)
      ) {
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

  // Build flat list of actionable items for keyboard nav
  const flatItems: { action: () => void; label: string }[] = []
  if (results) {
    results.vacancies.forEach(v => flatItems.push({
      label: v.title,
      action: () => navigate(`/vacancies?q=${encodeURIComponent(v.title)}`),
    }))
    results.skills.forEach(s => flatItems.push({
      label: s.name,
      action: () => navigate(`/vacancies?skill=${encodeURIComponent(s.name)}`),
    }))
    results.people.forEach(p => flatItems.push({
      label: p.name,
      action: () => navigate(`/messages/${p.id}`),
    }))
    results.channels.forEach(c => flatItems.push({
      label: c.name,
      action: () => navigate(`/channels/${c.slug}`),
    }))
    results.messages.forEach(m => flatItems.push({
      label: m.text,
      action: () => {
        const ts = Date.now()
        if (m.type === 'channel') {
          navigate(`/channels/${m.channel_slug}?highlight=${m.message_id}&_t=${ts}`)
        } else {
          navigate(`/messages/${m.user_id}?highlight=${m.message_id}&_t=${ts}`)
        }
      },
    }))
    results.shop_products?.forEach(p => flatItems.push({
      label: p.title,
      action: () => navigate(`/shop/product/${p.slug}`),
    }))
  }

  const handleKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setOpen(false)
      inputRef.current?.blur()
      return
    }
    if (e.key === 'ArrowDown') {
      e.preventDefault()
      setSelectedIdx(i => Math.min(i + 1, flatItems.length - 1))
      return
    }
    if (e.key === 'ArrowUp') {
      e.preventDefault()
      setSelectedIdx(i => Math.max(i - 1, -1))
      return
    }
    if (e.key === 'Enter') {
      e.preventDefault()
      if (selectedIdx >= 0 && selectedIdx < flatItems.length) {
        flatItems[selectedIdx].action()
        setOpen(false)
        setQuery('')
      } else if (query.trim()) {
        navigate(`/vacancies?q=${encodeURIComponent(query.trim())}`)
        setOpen(false)
        setQuery('')
      }
    }
  }

  const handleItemClick = (action: () => void) => {
    action()
    setOpen(false)
    setQuery('')
  }

  const totalResults = results
    ? results.vacancies.length + results.skills.length + results.people.length +
      results.channels.length + results.messages.length + (results.shop_products?.length || 0)
    : 0

  let itemCounter = 0

  const isRu = language === 'ru'

  return (
    <div className="relative flex-1 max-w-lg">
      <div className="relative">
        <Search className="absolute left-2.5 top-2.5 size-4 text-muted-foreground pointer-events-none" />
        <input aria-label="Поиск"
          ref={inputRef}
          type="text"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onFocus={() => { if (query.length >= 2 && results) setOpen(true) }}
          onKeyDown={handleKeyDown}
          placeholder={isRu ? 'Поиск' : 'Search'}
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
        <div
          ref={dropdownRef}
          className="absolute top-full left-0 right-0 mt-1 bg-popover border rounded-xl shadow-2xl overflow-hidden z-50 max-h-[70vh] overflow-y-auto"
        >
          {loading && !results && (
            <div className="p-6 text-center text-sm text-muted-foreground">
              {isRu ? 'Поиск...' : 'Searching...'}
            </div>
          )}

          {results && totalResults === 0 && (
            <div className="p-6 text-center text-sm text-muted-foreground">
              {isRu ? 'Ничего не найдено' : 'No results found'}
            </div>
          )}

          {results && totalResults > 0 && (
            <>
              {/* Vacancies */}
              {results.vacancies.length > 0 && (
                <div>
                  <div className="px-3 py-2 text-[11px] font-semibold uppercase text-muted-foreground tracking-wider flex items-center gap-1.5">
                    <Briefcase className="size-3.5" />
                    {isRu ? 'Вакансии' : 'Vacancies'}
                  </div>
                  {results.vacancies.map((v) => {
                    const idx = itemCounter++
                    return (
                      <button type="button"
                        key={v.id}
                        onClick={() => handleItemClick(() => navigate(`/vacancies?q=${encodeURIComponent(v.title)}`))}
                        className={cn(
                          "w-full text-left px-3 py-2 flex items-center gap-3 hover:bg-accent transition-colors",
                          selectedIdx === idx && "bg-accent"
                        )}
                      >
                        <div className="size-8 rounded-lg bg-blue-500/10 text-blue-500 flex items-center justify-center shrink-0">
                          <Briefcase className="size-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{v.title}</p>
                          <p className="text-xs text-muted-foreground truncate">
                            {v.company}{v.area ? ` · ${v.area}` : ''}{v.salary ? ` · ${v.salary}` : ''}
                          </p>
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}

              {/* Skills */}
              {results.skills.length > 0 && (
                <div>
                  <div className="px-3 py-2 text-[11px] font-semibold uppercase text-muted-foreground tracking-wider flex items-center gap-1.5 border-t">
                    <Zap className="size-3.5" />
                    {isRu ? 'Навыки' : 'Skills'}
                  </div>
                  <div className="px-3 pb-2 flex flex-wrap gap-1.5">
                    {results.skills.map((s) => {
                      const idx = itemCounter++
                      return (
                        <button type="button"
                          key={s.name}
                          onClick={() => handleItemClick(() => navigate(`/vacancies?skill=${encodeURIComponent(s.name)}`))}
                          className={cn(
                            "inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-medium bg-primary/10 text-primary hover:bg-primary/20 transition-colors",
                            selectedIdx === idx && "ring-2 ring-primary"
                          )}
                        >
                          {s.name}
                          <span className="text-[10px] text-primary/60">{s.count}</span>
                        </button>
                      )
                    })}
                  </div>
                </div>
              )}

              {/* People */}
              {results.people.length > 0 && (
                <div>
                  <div className="px-3 py-2 text-[11px] font-semibold uppercase text-muted-foreground tracking-wider flex items-center gap-1.5 border-t">
                    <Users className="size-3.5" />
                    {isRu ? 'Люди' : 'People'}
                  </div>
                  {results.people.map((p) => {
                    const idx = itemCounter++
                    const initials = p.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
                    return (
                      <button type="button"
                        key={p.id}
                        onClick={() => handleItemClick(() => navigate(`/messages/${p.id}`))}
                        className={cn(
                          "w-full text-left px-3 py-2 flex items-center gap-3 hover:bg-accent transition-colors",
                          selectedIdx === idx && "bg-accent"
                        )}
                      >
                        <Avatar className="size-8">
                          {p.avatar_url && <AvatarImage src={p.avatar_url} />}
                          <AvatarFallback className="text-[10px]">{initials}</AvatarFallback>
                        </Avatar>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2">
                            <p className="text-sm font-medium truncate">{p.name}</p>
                            {p.username && <span className="text-xs text-muted-foreground shrink-0">@{p.username}</span>}
                          </div>
                          {p.job_title && <p className="text-xs text-muted-foreground truncate">{p.job_title}</p>}
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}

              {/* Channels */}
              {results.channels.length > 0 && (
                <div>
                  <div className="px-3 py-2 text-[11px] font-semibold uppercase text-muted-foreground tracking-wider flex items-center gap-1.5 border-t">
                    <Hash className="size-3.5" />
                    {isRu ? 'Сообщество' : 'Community'}
                  </div>
                  {results.channels.map((c) => {
                    const idx = itemCounter++
                    return (
                      <button type="button"
                        key={c.slug}
                        onClick={() => handleItemClick(() => navigate(`/channels/${c.slug}`))}
                        className={cn(
                          "w-full text-left px-3 py-2 flex items-center gap-3 hover:bg-accent transition-colors",
                          selectedIdx === idx && "bg-accent"
                        )}
                      >
                        <div className="size-8 rounded-lg bg-green-500/10 text-green-500 flex items-center justify-center shrink-0">
                          <Hash className="size-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium">{c.name}</p>
                          {c.description && <p className="text-xs text-muted-foreground truncate">{c.description}</p>}
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}

              {/* Messages */}
              {results.messages.length > 0 && (
                <div>
                  <div className="px-3 py-2 text-[11px] font-semibold uppercase text-muted-foreground tracking-wider flex items-center gap-1.5 border-t">
                    <MessageCircle className="size-3.5" />
                    {isRu ? 'Сообщения' : 'Messages'}
                  </div>
                  {results.messages.map((m) => {
                    const idx = itemCounter++
                    const isChannel = m.type === 'channel'
                    return (
                      <button type="button"
                        key={m.message_id}
                        onClick={() => handleItemClick(() => {
                          const ts = Date.now()
                          isChannel ? navigate(`/channels/${m.channel_slug}?highlight=${m.message_id}&_t=${ts}`) : navigate(`/messages/${m.user_id}?highlight=${m.message_id}&_t=${ts}`)
                        })}
                        className={cn(
                          "w-full text-left px-3 py-2 flex items-center gap-3 hover:bg-accent transition-colors",
                          selectedIdx === idx && "bg-accent"
                        )}
                      >
                        <div className={cn(
                          "size-8 rounded-lg flex items-center justify-center shrink-0",
                          isChannel ? "bg-purple-500/10 text-purple-500" : "bg-orange-500/10 text-orange-500"
                        )}>
                          {isChannel ? <Hash className="size-4" /> : <MessageCircle className="size-4" />}
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-1.5">
                            <span className="text-xs font-medium text-muted-foreground">
                              {isChannel ? `#${m.channel_name}` : m.sender_name}
                            </span>
                          </div>
                          <p className="text-sm truncate">{m.text}</p>
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}

              {/* Shop products */}
              {results.shop_products?.length > 0 && (
                <div>
                  <div className="px-3 py-2 text-[11px] font-semibold uppercase text-muted-foreground tracking-wider flex items-center gap-1.5 border-t">
                    <ShoppingBag className="size-3.5" />
                    {isRu ? 'Магазин' : 'Shop'}
                  </div>
                  {results.shop_products.map((p) => {
                    const idx = itemCounter++
                    return (
                      <button type="button"
                        key={p.id}
                        onClick={() => handleItemClick(() => navigate(`/shop/product/${p.slug}`))}
                        className={cn(
                          "w-full text-left px-3 py-2 flex items-center gap-3 hover:bg-accent transition-colors",
                          selectedIdx === idx && "bg-accent"
                        )}
                      >
                        <div className="size-8 rounded-lg bg-amber-500/10 text-amber-500 flex items-center justify-center shrink-0">
                          <ShoppingBag className="size-4" />
                        </div>
                        <div className="flex-1 min-w-0">
                          <p className="text-sm font-medium truncate">{p.title}</p>
                          <p className="text-xs text-muted-foreground">{(p.price / 100).toLocaleString('ru-RU')} ₽</p>
                        </div>
                      </button>
                    )
                  })}
                </div>
              )}

              {/* Footer: show all in vacancies */}
              <button type="button"
                onClick={() => handleItemClick(() => navigate(`/vacancies?q=${encodeURIComponent(query)}`))}
                className="w-full px-3 py-2.5 text-sm text-primary hover:bg-accent transition-colors border-t text-center font-medium"
              >
                {isRu ? `Все результаты по «${query}»` : `All results for "${query}"`}
              </button>
            </>
          )}
        </div>
      )}
    </div>
  )
}


// ---------- Navbar ----------
export default function Navbar() {
  const { theme, setTheme, language, user, logout } = useAppStore()
  const navigate = useNavigate()
  const [notifications, setNotifications] = useState<NotifItem[]>([])
  const [readIds, setReadIds] = useState<Set<string>>(() => getStoredSet(READ_STORAGE_KEY))
  const [dismissedIds, setDismissedIds] = useState<Set<string>>(() => getStoredSet(DISMISSED_STORAGE_KEY))
  const [notifOpen, setNotifOpen] = useState(false)

  useEffect(() => {
    if (!user) return
    const viewedRecs = [...getStoredSet(VIEWED_REC_STORAGE_KEY)]
    api.getNotifications(viewedRecs).then(setNotifications).catch(() => {})
  }, [user])

  const visibleNotifications = notifications.filter(n => !dismissedIds.has(n.id))
  const unreadCount = visibleNotifications.filter(n => !readIds.has(n.id)).length

  const markAllRead = useCallback(() => {
    const allIds = new Set(readIds)
    visibleNotifications.forEach(n => allIds.add(n.id))
    setReadIds(allIds)
    saveSet(READ_STORAGE_KEY, allIds)
  }, [visibleNotifications, readIds])

  const markRead = useCallback((id: string) => {
    const next = new Set(readIds)
    next.add(id)
    setReadIds(next)
    saveSet(READ_STORAGE_KEY, next)
    const notif = notifications.find(n => n.id === id)
    if (notif?.type === 'recommendation') {
      const viewedRecs = getStoredSet(VIEWED_REC_STORAGE_KEY)
      viewedRecs.add(id)
      saveSet(VIEWED_REC_STORAGE_KEY, viewedRecs)
    }
  }, [readIds, notifications])

  const dismiss = useCallback((e: React.MouseEvent, id: string) => {
    e.stopPropagation()
    const next = new Set(dismissedIds)
    next.add(id)
    setDismissedIds(next)
    saveSet(DISMISSED_STORAGE_KEY, next)
  }, [dismissedIds])

  const t = {
    ru: {
      profile: 'Профиль',
      settings: 'Настройки',
      logout: 'Выйти',
      notifications: 'Уведомления',
      markAllRead: 'Прочитать все',
      noNotifications: 'Нет уведомлений',
    },
    en: {
      profile: 'Profile',
      settings: 'Settings',
      logout: 'Log out',
      notifications: 'Notifications',
      markAllRead: 'Mark all read',
      noNotifications: 'No notifications',
    }
  }[language]

  const initials = user?.name
    ? user.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
    : '??'

  const handleLogout = () => {
    logout()
    navigate('/login')
  }

  return (
    <header className="h-16 border-b bg-background/95 backdrop-blur supports-[backdrop-filter]:bg-background/60 sticky top-0 z-40 px-6 flex items-center justify-between">
      <div className="flex items-center gap-4 flex-1">
        <Logo icon className="size-7 lg:hidden shrink-0" />

        <GlobalSearchDropdown />
      </div>

      <GlobalAudioPlayer />

      <div className="flex items-center gap-x-2 md:gap-x-4">
        <Button
          variant="ghost"
          size="icon"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
        >
          {theme === 'dark' ? <Sun className="size-5" /> : <Moon className="size-5" />}
        </Button>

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
                <div className="p-6 text-center text-sm text-muted-foreground">
                  {t.noNotifications}
                </div>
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
                        onClick={() => {
                          markRead(notif.id)
                          if (notif.type === 'recommendation' && notif.url) {
                            safeOpenInNewTab(notif.url)
                          }
                        }}
                        onKeyDown={(e) => {
                          if (e.key === 'Enter' || e.key === ' ') {
                            e.preventDefault()
                            markRead(notif.id)
                            if (notif.type === 'recommendation' && notif.url) {
                              safeOpenInNewTab(notif.url)
                            }
                          }
                        }}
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
                            {!isRead && (
                              <span className="size-2 bg-primary rounded-full shrink-0" />
                            )}
                          </div>
                          <p className="text-xs text-muted-foreground mt-0.5 line-clamp-2">{notif.description}</p>
                          <p className="text-[11px] text-muted-foreground/60 mt-1">{formatDistanceToNow(new Date(notif.time), { addSuffix: true, locale: ru })}</p>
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
                <p className="text-xs leading-none text-muted-foreground">
                  {user?.email || ''}
                </p>
              </div>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem asChild>
              <Link to="/profile" className="flex items-center w-full">
                <User className="mr-2 size-4" />
                <span>{t.profile}</span>
              </Link>
            </DropdownMenuItem>
            <DropdownMenuItem asChild>
              <Link to="/settings" className="flex items-center w-full">
                <SettingsIcon className="mr-2 size-4" />
                <span>{t.settings}</span>
              </Link>
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem className="text-destructive dark:text-yellow-400" onClick={handleLogout}>
              <LogOut className="mr-2 size-4" />
              <span>{t.logout}</span>
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </header>
  )
}
