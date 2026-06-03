import { Link, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  Briefcase,
  Sparkles,
  BarChart3,
  Bot,
  Heart,
  Mail,
  MessageSquare,
  MessageCircle,
  FolderOpen,
  Hammer,
  GraduationCap,
  Map,
} from 'lucide-react'
import { useAppStore } from '@/src/lib/store'
import Logo from './Logo'
import { PanelOpenIcon, PanelIdleIcon, PanelCloseIcon } from './PanelIcons'
import { useWsNotifStore } from '@/src/lib/useWebSocket'
import { cn } from '@/src/lib/utils'
import SidebarBadge from './SidebarBadge'

export default function Sidebar() {
  const location = useLocation()
  const { sidebarOpen, setSidebarOpen, language } = useAppStore()
  const { unreadInvitations, unreadMessages, unreadChannels, totalUnreadDMs, channelMentions, unreadSideJobs } = useWsNotifStore()
  const totalUnreadChannels = Object.values(unreadChannels).reduce((a, b) => a + b, 0)
  const totalMentions = Object.values(channelMentions).reduce((a, b) => a + b, 0)

  const menuItems = [
    { icon: LayoutDashboard, label: language === 'ru' ? 'Обзор' : 'Overview', path: '/dashboard' },
    { icon: Briefcase, label: language === 'ru' ? 'Вакансии' : 'Vacancies', path: '/vacancies' },
    { icon: GraduationCap, label: language === 'ru' ? 'Стажировка' : 'Internship', path: '/internships' },
    { icon: BarChart3, label: language === 'ru' ? 'Аналитика' : 'Analytics', path: '/analytics' },
    { icon: Heart, label: language === 'ru' ? 'Избранное' : 'Favorites', path: '/favorites' },
    { icon: Sparkles, label: language === 'ru' ? 'Рекомендации' : 'Recommendations', path: '/recommendations' },
    { icon: Bot, label: language === 'ru' ? 'Ассистент' : 'Assistant', path: '/chat' },
    { icon: FolderOpen, label: language === 'ru' ? 'Портфолио' : 'Portfolio', path: '/portfolio' },
    { icon: MessageCircle, label: language === 'ru' ? 'Сообщения' : 'Messages', path: '/messages', badge: 'dm' as const },
    { icon: MessageSquare, label: language === 'ru' ? 'Сообщество' : 'Community', path: '/channels', badge: 'channels' as const },
    { icon: Mail, label: language === 'ru' ? 'Приглашения' : 'Invitations', path: '/invitations', badge: 'invitations' as const },
    { icon: Hammer, label: language === 'ru' ? 'Подработки' : 'Side Jobs', path: '/side-jobs', badge: 'sidejobs' as const },
  ]

  const badgeCount = (kind?: 'dm' | 'channels' | 'invitations' | 'sidejobs'): number => {
    if (kind === 'dm') return totalUnreadDMs
    if (kind === 'channels') return totalUnreadChannels
    if (kind === 'invitations') return unreadInvitations + unreadMessages
    if (kind === 'sidejobs') return unreadSideJobs
    return 0
  }

  return (
    <aside className={cn(
      "fixed left-0 top-0 h-full bg-card border-r z-50 transition-all duration-300 hidden lg:flex flex-col",
      sidebarOpen ? "w-64" : "w-20"
    )}>
      <div className={cn(
        "border-b relative h-16 flex items-center",
        sidebarOpen ? "px-4 justify-center" : "justify-center",
      )}>
        {sidebarOpen ? (
          <>
            <Logo className="h-7" />
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label={language === 'ru' ? 'Свернуть боковую панель' : 'Collapse sidebar'}
              className="group/toggle absolute right-3 top-1/2 -translate-y-1/2 flex items-center justify-center size-10 rounded-xl text-muted-foreground hover:bg-accent hover:text-foreground transition-colors"
            >
              <PanelIdleIcon className="size-5 transition-opacity duration-150 group-hover/toggle:opacity-0" />
              <PanelCloseIcon className="absolute size-5 opacity-0 transition-opacity duration-150 group-hover/toggle:opacity-100 text-foreground" />
              <span className="pointer-events-none absolute top-full mt-2 right-0 whitespace-nowrap rounded-xl bg-foreground text-background px-3.5 py-2 text-[12px] font-medium opacity-0 -translate-y-1 group-hover/toggle:opacity-100 group-hover/toggle:translate-y-0 transition-all duration-150 shadow-lg z-50">
                {language === 'ru' ? 'Свернуть боковую панель' : 'Collapse sidebar'}
              </span>
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label={language === 'ru' ? 'Открыть боковую панель' : 'Open sidebar'}
            className="group relative flex items-center justify-center size-11"
          >
            <Logo icon className="size-8 transition-all duration-200 group-hover:opacity-0 group-hover:scale-90" />
            <span className="absolute inset-0 flex items-center justify-center rounded-2xl bg-muted border border-border/60 shadow-sm opacity-0 scale-90 transition-all duration-200 group-hover:opacity-100 group-hover:scale-100">
              <PanelOpenIcon className="size-5 text-foreground" />
            </span>
            <span className="pointer-events-none absolute left-full ml-3 whitespace-nowrap rounded-xl bg-foreground text-background px-3.5 py-2 text-[12px] font-medium opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150 shadow-lg z-50">
              {language === 'ru' ? 'Открыть боковую панель' : 'Open sidebar'}
            </span>
          </button>
        )}
      </div>

      <nav className="flex-1 py-6 px-3 space-y-2">
        {menuItems.map((item) => {
          const isActive = item.path === '/channels'
            ? location.pathname.startsWith('/channels')
            : item.path === '/messages'
              ? location.pathname.startsWith('/messages')
              : item.path === '/portfolio'
                ? location.pathname.startsWith('/portfolio')
                : location.pathname === item.path
          return (
            <Link
              key={item.path}
              to={item.path}
              onClick={() => {}}
              className={cn(
                "flex items-center px-3 py-2 rounded-md transition-colors group relative",
                isActive
                  ? "bg-primary text-primary-foreground"
                  : "hover:bg-accent hover:text-accent-foreground text-muted-foreground"
              )}
            >
              {sidebarOpen ? (
                <item.icon className="size-5 shrink-0 mr-3" />
              ) : (
                <span className="relative shrink-0">
                  <item.icon className="size-5" />
                  <SidebarBadge
                    count={badgeCount(item.badge)}
                    isActive={isActive}
                    sidebarOpen={false}
                    mentionDot={item.badge === 'channels' && totalMentions > 0}
                  />
                </span>
              )}
              {sidebarOpen && <span className="font-medium">{item.label}</span>}
              {sidebarOpen && (
                <SidebarBadge
                  count={badgeCount(item.badge)}
                  isActive={isActive}
                  sidebarOpen
                  mentionDot={item.badge === 'channels' && totalMentions > 0}
                />
              )}
            </Link>
          )
        })}
      </nav>

      <div className="px-3 pb-4 pt-2 border-t border-border/60">
        <Link
          to="/trajectory"
          className={cn(
            "group relative flex items-center overflow-hidden rounded-xl transition-all duration-300",
            "bg-gradient-to-br from-amber-300 via-yellow-400 to-amber-500 text-black",
            "shadow-[0_4px_20px_-4px_rgba(245,158,11,0.6)] hover:shadow-[0_6px_28px_-4px_rgba(245,158,11,0.85)]",
            "ring-1 ring-black/10 hover:-translate-y-0.5",
            location.pathname === '/trajectory' && "ring-2 ring-black/40",
            sidebarOpen ? "px-3.5 py-3" : "justify-center p-3",
          )}
        >
          <span className="absolute inset-0 bg-[radial-gradient(circle_at_top_right,rgba(255,255,255,0.55),transparent_55%)] opacity-70" />
          <span className="relative flex size-9 shrink-0 items-center justify-center rounded-lg bg-black/10 backdrop-blur-sm">
            <Map className="size-5" />
          </span>
          {sidebarOpen && (
            <span className="relative ml-3 flex flex-col leading-tight">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-black/60">
                roadmap
              </span>
              <span className="text-[15px] font-extrabold">
                {language === 'ru' ? 'Моя траектория' : 'My Trajectory'}
              </span>
            </span>
          )}
          {!sidebarOpen && (
            <span className="pointer-events-none absolute left-full ml-3 whitespace-nowrap rounded-xl bg-foreground text-background px-3.5 py-2 text-[12px] font-medium opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150 shadow-lg z-50">
              {language === 'ru' ? 'Моя траектория' : 'My Trajectory'}
            </span>
          )}
        </Link>
      </div>
    </aside>
  )
}
