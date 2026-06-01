import { Link, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  Briefcase,
  Users,
  Mail,
  CalendarDays,
  Bot,
  HardDrive,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  Hammer,
  GraduationCap,
  UserCog,
} from 'lucide-react'
import { useAppStore } from '@/src/lib/store'
import { useWsNotifStore } from '@/src/lib/useWebSocket'
import { cn } from '@/src/lib/utils'
import { Button } from '@/src/components/ui/button'
import Logo from '@/src/components/layout/Logo'

export default function EmployerSidebar() {
  const location = useLocation()
  const { sidebarOpen, setSidebarOpen, language } = useAppStore()
  const { unreadInvitations, unreadMessages, unreadSideJobs } = useWsNotifStore()
  const ru = language === 'ru'

  const menuItems = [
    { icon: LayoutDashboard, label: ru ? 'Дашборд' : 'Dashboard', path: '/employer' },
    { icon: Briefcase, label: ru ? 'Мои вакансии' : 'My Vacancies', path: '/employer/vacancies' },
    { icon: Users, label: ru ? 'Кандидаты' : 'Candidates', path: '/employer/candidates' },
    { icon: Sparkles, label: ru ? 'Рекомендации' : 'Recommendations', path: '/employer/recommendations' },
    { icon: Mail, label: ru ? 'Приглашения' : 'Invitations', path: '/employer/invitations', notifKey: 'invitations' as const },
    { icon: Hammer, label: ru ? 'Подработки' : 'Side Jobs', path: '/employer/side-jobs', notifKey: 'sidejobs' as const },
    { icon: GraduationCap, label: ru ? 'Стажировка' : 'Internship', path: '/employer/internships' },
    { icon: CalendarDays, label: ru ? 'Календарь' : 'Calendar', path: '/employer/calendar' },
    { icon: Bot, label: ru ? 'Ассистент' : 'Assistant', path: '/employer/ai-chat' },
    { icon: HardDrive, label: ru ? 'Файлы' : 'Files', path: '/employer/files' },
    { icon: UserCog, label: ru ? 'Команда' : 'Team', path: '/employer/team' },
  ]

  return (
    <aside className={cn(
      "fixed left-0 top-0 h-full bg-card border-r z-50 transition-all duration-300 hidden lg:flex flex-col",
      sidebarOpen ? "w-64" : "w-20"
    )}>
      <div className="h-16 flex items-center px-6">
        {sidebarOpen ? (
          <div className="relative inline-flex items-end min-w-0">
            <Logo className="h-6 shrink-0" />
            <span className="text-[11px] text-muted-foreground whitespace-nowrap leading-none absolute -top-1.5 right-0 translate-x-full ml-0.5">
              {ru ? 'Работодатель' : 'Employer'}
            </span>
          </div>
        ) : (
          <Logo className="h-6" icon />
        )}
      </div>

      <nav className="flex-1 py-6 px-3 space-y-2">
        {menuItems.map((item) => {
          const isActive = item.path === '/employer'
            ? location.pathname === '/employer'
            : location.pathname.startsWith(item.path)
          const notifCount = item.notifKey === 'invitations'
            ? unreadInvitations + unreadMessages
            : item.notifKey === 'sidejobs'
              ? unreadSideJobs
              : 0

          return (
            <Link
              key={item.path}
              to={item.path}
              className={cn(
                "flex items-center px-3 py-2 rounded-md transition-colors group relative",
                isActive
                  ? "bg-primary text-primary-foreground"
                  : "hover:bg-accent hover:text-accent-foreground text-muted-foreground"
              )}
            >
              <item.icon className={cn("size-5 shrink-0", sidebarOpen && "mr-3")} />
              {sidebarOpen && <span className="font-medium">{item.label}</span>}
              {notifCount > 0 && (
                <span className={cn(
                  "flex items-center justify-center text-[10px] font-bold rounded-full min-w-[18px] h-[18px] px-1",
                  isActive
                    ? "bg-primary-foreground text-primary"
                    : "bg-red-500 dark:bg-yellow-500 text-white dark:text-black",
                  sidebarOpen ? "ml-auto" : "absolute -top-1 -right-1"
                )}>
                  {notifCount > 99 ? '99+' : notifCount}
                </span>
              )}
            </Link>
          )
        })}
      </nav>

      <div className="p-4 border-t flex justify-end">
        <Button variant="ghost" size="icon" onClick={() => setSidebarOpen(!sidebarOpen)}>
          {sidebarOpen ? <ChevronLeft className="size-5" /> : <ChevronRight className="size-5" />}
        </Button>
      </div>
    </aside>
  )
}
