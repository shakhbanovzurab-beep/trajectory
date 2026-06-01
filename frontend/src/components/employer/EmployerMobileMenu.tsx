import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  Briefcase,
  Users,
  Sparkles,
  Mail,
  Building2,
  CalendarDays,
  Bot,
  HardDrive,
  GraduationCap,
  MoreHorizontal,
  X,
  ArrowLeft,
  User,
  UserCog,
  Settings as SettingsIcon,
} from 'lucide-react'
import { useAppStore } from '@/src/lib/store'
import { useWsNotifStore } from '@/src/lib/useWebSocket'
import { cn } from '@/src/lib/utils'
import { LazyMotion, domAnimation, m, AnimatePresence } from 'motion/react'

interface Props {
  open?: boolean
  onOpenChange?: (v: boolean) => void
}

export default function EmployerMobileMenu({ open, onOpenChange }: Props = {}) {
  const location = useLocation()
  const navigate = useNavigate()
  const { logout, language } = useAppStore()
  const { unreadInvitations, unreadMessages } = useWsNotifStore()
  const [internalOpen, setInternalOpen] = useState(false)
  const moreOpen = open ?? internalOpen
  const setMoreOpen = onOpenChange ?? setInternalOpen
  const ru = language === 'ru'

  const tabs = [
    { icon: LayoutDashboard, label: ru ? 'Главная' : 'Home', path: '/employer' },
    { icon: Briefcase, label: ru ? 'Вакансии' : 'Vacancies', path: '/employer/vacancies' },
    { icon: Users, label: ru ? 'Кандидаты' : 'Candidates', path: '/employer/candidates' },
    { icon: Mail, label: ru ? 'Приглашения' : 'Invitations', path: '/employer/invitations', notifKey: 'invitations' as const },
  ]

  const moreItems = [
    { icon: Sparkles, label: ru ? 'Рекоменд.' : 'Recommend.', path: '/employer/recommendations' },
    { icon: Building2, label: ru ? 'Компания' : 'Company', path: '/employer/company' },
    { icon: CalendarDays, label: ru ? 'Календарь' : 'Calendar', path: '/employer/calendar' },
    { icon: Bot, label: ru ? 'Ассистент' : 'Assistant', path: '/employer/ai-chat' },
    { icon: HardDrive, label: ru ? 'Файлы' : 'Files', path: '/employer/files' },
    { icon: UserCog, label: ru ? 'Команда' : 'Team', path: '/employer/team' },
    { icon: GraduationCap, label: ru ? 'Стажировка' : 'Internship', path: '/employer/internships' },
    { icon: User, label: ru ? 'Профиль' : 'Profile', path: '/employer/profile' },
    { icon: SettingsIcon, label: ru ? 'Настройки' : 'Settings', path: '/employer/settings' },
  ]

  const invitationsBadge = unreadInvitations + unreadMessages

  const isTabActive = (path: string) =>
    path === '/employer' ? location.pathname === '/employer' : location.pathname.startsWith(path)

  const isMoreActive = moreItems.some(item => location.pathname.startsWith(item.path))

  return (
    <>
      <nav
        className="fixed bottom-0 left-0 right-0 bg-card border-t z-50 lg:hidden"
        style={{ paddingBottom: 'env(safe-area-inset-bottom, 0px)' }}
      >
        <div className="flex items-stretch">
          {tabs.map((tab) => {
            const active = isTabActive(tab.path)
            const badge = tab.notifKey === 'invitations' ? invitationsBadge : 0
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
                  {badge > 0 && (
                    <span className="absolute -top-1.5 -right-2.5 min-w-[16px] h-4 px-1 bg-red-500 text-white text-[10px] font-bold rounded-full flex items-center justify-center">
                      {badge > 99 ? '99+' : badge}
                    </span>
                  )}
                </div>
                <span className="text-[10px] mt-0.5 font-medium">{tab.label}</span>
                {active && <div className="absolute top-0 left-1/4 right-1/4 h-0.5 bg-primary rounded-full" />}
              </Link>
            )
          })}

          <button type="button"
            onClick={() => setMoreOpen(true)}
            className={cn(
              "flex-1 flex flex-col items-center justify-center py-2 relative transition-colors",
              isMoreActive || moreOpen ? "text-primary" : "text-muted-foreground"
            )}
          >
            <MoreHorizontal className="size-5" />
            <span className="text-[10px] mt-0.5 font-medium">{ru ? 'Ещё' : 'More'}</span>
            {isMoreActive && <div className="absolute top-0 left-1/4 right-1/4 h-0.5 bg-primary rounded-full" />}
          </button>
        </div>
      </nav>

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

                <nav className="px-3 pb-3 grid grid-cols-4 gap-1">
                  {moreItems.map((item) => {
                    const active = location.pathname.startsWith(item.path)
                    return (
                      <Link
                        key={item.path}
                        to={item.path}
                        onClick={() => setMoreOpen(false)}
                        className={cn(
                          "flex flex-col items-center justify-center p-3 rounded-xl transition-colors",
                          active ? "bg-primary/10 text-primary" : "text-muted-foreground hover:bg-muted"
                        )}
                      >
                        <item.icon className="size-6" />
                        <span className="text-[10px] mt-1.5 font-medium text-center leading-tight">{item.label}</span>
                      </Link>
                    )
                  })}
                </nav>

                <div className="px-4 pb-4 border-t pt-3">
                  <button type="button"
                    onClick={() => { logout(); navigate('/login') }}
                    className="flex items-center gap-2 text-sm text-destructive dark:text-yellow-400 font-medium"
                  >
                    <ArrowLeft className="size-4" />
                    {ru ? 'Выйти' : 'Log out'}
                  </button>
                </div>
              </m.div>
            </>
          )}
        </AnimatePresence>
      </LazyMotion>
    </>
  )
}
