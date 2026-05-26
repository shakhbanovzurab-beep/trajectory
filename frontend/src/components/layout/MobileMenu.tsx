import { useState } from 'react'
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
  GraduationCap,
  Hammer,
  MoreHorizontal,
  X,
} from 'lucide-react'
import { useAppStore } from '@/src/lib/store'
import { useWsNotifStore } from '@/src/lib/useWebSocket'
import { cn } from '@/src/lib/utils'
import { LazyMotion, domAnimation, m, AnimatePresence } from 'motion/react'

export default function MobileMenu() {
  const location = useLocation()
  const { language } = useAppStore()
  const { unreadInvitations, unreadMessages, unreadChannels, totalUnreadDMs, channelMentions, unreadSideJobs } = useWsNotifStore()
  const totalUnreadChannels = Object.values(unreadChannels).reduce((a, b) => a + b, 0)
  const totalMentions = Object.values(channelMentions).reduce((a, b) => a + b, 0)
  const [moreOpen, setMoreOpen] = useState(false)
  const ru = language === 'ru'

  // Main 4 tabs + More
  const mainTabs = [
    { icon: LayoutDashboard, label: ru ? 'Главная' : 'Home', path: '/dashboard' },
    { icon: MessageSquare, label: ru ? 'Сообщество' : 'Community', path: '/channels', badge: totalUnreadChannels, mentionDot: totalMentions > 0 },
    { icon: MessageCircle, label: ru ? 'Чаты' : 'Chats', path: '/messages', badge: totalUnreadDMs },
    { icon: Briefcase, label: ru ? 'Вакансии' : 'Jobs', path: '/vacancies' },
  ]

  const tabs = mainTabs

  // "More" menu items
  const moreItems = [
    { icon: BarChart3, label: ru ? 'Аналитика' : 'Analytics', path: '/analytics' },
    { icon: Heart, label: ru ? 'Избранное' : 'Favorites', path: '/favorites' },
    { icon: Sparkles, label: ru ? 'Рекомендации' : 'Recommend.', path: '/recommendations' },
    { icon: Bot, label: ru ? 'Ассистент' : 'Assistant', path: '/chat' },
    { icon: FolderOpen, label: ru ? 'Портфолио' : 'Portfolio', path: '/portfolio' },
    { icon: GraduationCap, label: ru ? 'Стажировка' : 'Internship', path: '/internships' },
    { icon: Hammer, label: ru ? 'Подработки' : 'Side Jobs', path: '/side-jobs', badge: unreadSideJobs },
    { icon: Mail, label: ru ? 'Приглашения' : 'Invitations', path: '/invitations', badge: unreadInvitations + unreadMessages },
  ]

  const isTabActive = (path: string) => {
    if (path === '/channels') return location.pathname.startsWith('/channels')
    if (path === '/messages') return location.pathname.startsWith('/messages')
    return location.pathname === path
  }

  // Check if current page is in "more" items
  const isMoreActive = moreItems.some(item => location.pathname === item.path || location.pathname.startsWith(item.path + '/'))

  return (
    <>
      {/* Bottom Tab Bar */}
      <nav className="fixed bottom-0 left-0 right-0 bg-card border-t z-50 lg:hidden" style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}>
        <div className="flex items-stretch">
          {tabs.map((tab) => {
            const active = isTabActive(tab.path)
            return (
              <Link
                key={tab.path}
                to={tab.path}
                className={cn(
                  "flex-1 flex flex-col items-center justify-center py-2 relative transition-colors",
                  active ? "text-primary" : "text-muted-foreground"
                )}
              >
                <div className="relative">
                  <tab.icon className="size-5" />
                  {tab.badge ? (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 bg-red-500 dark:bg-yellow-400 text-white dark:text-black text-[10px] font-bold rounded-full flex items-center justify-center">
                      {tab.badge > 99 ? '99+' : tab.badge}
                    </span>
                  ) : null}
                  {(tab as { mentionDot?: boolean }).mentionDot && !tab.badge ? (
                    <span className="absolute -top-1 -right-1 size-2 rounded-full bg-red-500 ring-2 ring-card" />
                  ) : null}
                </div>
                <span className="text-[10px] mt-0.5 font-medium">{tab.label}</span>
                {active && <div className="absolute top-0 left-1/4 right-1/4 h-0.5 bg-primary rounded-full" />}
              </Link>
            )
          })}

          {/* More tab */}
          {(
            <button type="button"
              onClick={() => setMoreOpen(true)}
              className={cn(
                "flex-1 flex flex-col items-center justify-center py-2 relative transition-colors",
                isMoreActive || moreOpen ? "text-primary" : "text-muted-foreground"
              )}
            >
              <div className="relative">
                <MoreHorizontal className="size-5" />
                {(unreadInvitations + unreadMessages + unreadSideJobs) > 0 && (
                  <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 bg-red-500 dark:bg-yellow-400 text-white dark:text-black text-[10px] font-bold rounded-full flex items-center justify-center">
                    {(unreadInvitations + unreadMessages + unreadSideJobs) > 99 ? '99+' : (unreadInvitations + unreadMessages + unreadSideJobs)}
                  </span>
                )}
              </div>
              <span className="text-[10px] mt-0.5 font-medium">{ru ? 'Ещё' : 'More'}</span>
              {isMoreActive && <div className="absolute top-0 left-1/4 right-1/4 h-0.5 bg-primary rounded-full" />}
            </button>
          )}
        </div>
      </nav>

      {/* More Sheet */}
      <LazyMotion features={domAnimation}>
        <AnimatePresence>
          {moreOpen && (
            <>
              <m.div
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                onClick={() => setMoreOpen(false)}
                className="fixed inset-0 bg-black/40 z-[80] lg:hidden"
              />
              <m.div
                initial={{ y: '100%' }}
                animate={{ y: 0 }}
                exit={{ y: '100%' }}
                transition={{ type: 'spring', damping: 30, stiffness: 300 }}
                className="fixed bottom-0 left-0 right-0 bg-card rounded-t-2xl z-[90] lg:hidden shadow-2xl"
                style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
              >
                {/* Handle bar */}
                <div className="flex justify-center pt-3 pb-2">
                  <div className="w-10 h-1 bg-muted-foreground/30 rounded-full" />
                </div>

                <div className="flex items-center justify-between px-5 pb-3">
                  <h3 className="font-semibold text-base">{ru ? 'Ещё' : 'More'}</h3>
                  <button type="button"
                    onClick={() => setMoreOpen(false)}
                    className="size-8 rounded-full flex items-center justify-center bg-muted hover:bg-muted/80 transition-colors"
                  >
                    <X className="size-4" />
                  </button>
                </div>

                <nav className="px-3 pb-4 grid grid-cols-4 gap-1">
                  {moreItems.map((item) => {
                    const active = location.pathname === item.path || location.pathname.startsWith(item.path + '/')
                    return (
                      <Link
                        key={item.path}
                        to={item.path}
                        onClick={() => setMoreOpen(false)}
                        className={cn(
                          "flex flex-col items-center justify-center p-3 rounded-xl transition-colors relative",
                          active
                            ? "bg-primary/10 text-primary"
                            : "text-muted-foreground hover:bg-muted"
                        )}
                      >
                        <div className="relative">
                          <item.icon className="size-6" />
                          {item.badge ? (
                            <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 bg-red-500 dark:bg-yellow-400 text-white dark:text-black text-[10px] font-bold rounded-full flex items-center justify-center">
                              {item.badge > 99 ? '99+' : item.badge}
                            </span>
                          ) : null}
                        </div>
                        <span className="text-[10px] mt-1.5 font-medium text-center leading-tight">{item.label}</span>
                      </Link>
                    )
                  })}
                </nav>
              </m.div>
            </>
          )}
        </AnimatePresence>
      </LazyMotion>
    </>
  )
}
