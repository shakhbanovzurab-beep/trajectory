import { Link, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  Briefcase,
  Sparkles,
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Bot,
  Heart,
  Mail,
  MessageSquare,
  MessageCircle,
  Mic,
  ShoppingBag,
  GraduationCap,
} from 'lucide-react'
import { useAppStore } from '@/src/lib/store'
import Logo from './Logo'
import { useWsNotifStore } from '@/src/lib/useWebSocket'
import { cn } from '@/src/lib/utils'
import { Button } from '@/src/components/ui/button'
import SidebarBadge from './SidebarBadge'

export default function Sidebar() {
  const location = useLocation()
  const { sidebarOpen, setSidebarOpen, language } = useAppStore()
  const { unreadInvitations, unreadMessages, unreadChannels, totalUnreadDMs, unreadShop, channelMentions } = useWsNotifStore()
  const totalUnreadChannels = Object.values(unreadChannels).reduce((a, b) => a + b, 0)
  const totalMentions = Object.values(channelMentions).reduce((a, b) => a + b, 0)

  const menuItems = [
    { icon: LayoutDashboard, label: language === 'ru' ? 'Обзор' : 'Overview', path: '/dashboard' },
    { icon: Briefcase, label: language === 'ru' ? 'Вакансии' : 'Vacancies', path: '/vacancies' },
    { icon: BarChart3, label: language === 'ru' ? 'Аналитика' : 'Analytics', path: '/analytics' },
    { icon: Heart, label: language === 'ru' ? 'Избранное' : 'Favorites', path: '/favorites' },
    { icon: Sparkles, label: language === 'ru' ? 'Рекомендации' : 'Recommendations', path: '/recommendations' },
    { icon: Bot, label: language === 'ru' ? 'Ассистент' : 'Assistant', path: '/chat' },
    { icon: GraduationCap, label: language === 'ru' ? 'Обучение' : 'Learn', path: '/learn' },
    { icon: Mic, label: language === 'ru' ? 'Тренажёр' : 'Interview', path: '/interview' },
    { icon: MessageCircle, label: language === 'ru' ? 'Сообщения' : 'Messages', path: '/messages', badge: 'dm' as const },
    { icon: MessageSquare, label: language === 'ru' ? 'Сообщество' : 'Community', path: '/channels', badge: 'channels' as const },
    { icon: Mail, label: language === 'ru' ? 'Приглашения' : 'Invitations', path: '/invitations', badge: 'invitations' as const },
    { icon: ShoppingBag, label: language === 'ru' ? 'Магазин' : 'Shop', path: '/shop', badge: 'shop' as const },
  ]

  const badgeCount = (kind?: 'dm' | 'channels' | 'invitations' | 'shop'): number => {
    if (kind === 'dm') return totalUnreadDMs
    if (kind === 'channels') return totalUnreadChannels
    if (kind === 'invitations') return unreadInvitations + unreadMessages
    if (kind === 'shop') return unreadShop
    return 0
  }

  return (
    <aside className={cn(
      "fixed left-0 top-0 h-full bg-card border-r z-50 transition-all duration-300 hidden lg:flex flex-col",
      sidebarOpen ? "w-64" : "w-20"
    )}>
      <div className="h-16 flex items-center justify-center border-b">
        {sidebarOpen ? (
          <Logo className="h-7" />
        ) : (
          <Logo icon className="h-8 w-8" />
        )}
      </div>

      <nav className="flex-1 py-6 px-3 space-y-2">
        {menuItems.map((item) => {
          const isActive = item.path === '/channels'
            ? location.pathname.startsWith('/channels')
            : item.path === '/messages'
              ? location.pathname.startsWith('/messages')
              : item.path === '/interview'
                ? location.pathname.startsWith('/interview')
                : item.path === '/learn'
                  ? location.pathname.startsWith('/learn')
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
                <item.icon className="w-5 h-5 shrink-0 mr-3" />
              ) : (
                <span className="relative shrink-0">
                  <item.icon className="w-5 h-5" />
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


      <div className="p-4 border-t">
        <Button
          variant="ghost"
          size="icon"
          className="w-full flex justify-center"
          onClick={() => setSidebarOpen(!sidebarOpen)}
        >
          {sidebarOpen ? <ChevronLeft className="w-5 h-5" /> : <ChevronRight className="w-5 h-5" />}
        </Button>
      </div>
    </aside>
  )
}
