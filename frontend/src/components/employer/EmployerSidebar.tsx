import { Link, useLocation } from 'react-router-dom'
import {
  LayoutDashboard,
  Briefcase,
  Users,
  Mail,
  CalendarDays,
  Bot,
  HardDrive,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  Hammer,
  GraduationCap,
} from 'lucide-react'
import { useAppStore } from '@/src/lib/store'
import { useWsNotifStore } from '@/src/lib/useWebSocket'
import { cn } from '@/src/lib/utils'
import Logo from '@/src/components/layout/Logo'

export default function EmployerSidebar() {
  const location = useLocation()
  const { sidebarOpen, setSidebarOpen, language } = useAppStore()
  const { unreadInvitations, unreadMessages } = useWsNotifStore()
  const ru = language === 'ru'

  const menuItems = [
    { icon: LayoutDashboard, label: ru ? 'Дашборд' : 'Dashboard', path: '/employer' },
    { icon: Briefcase, label: ru ? 'Мои вакансии' : 'My Vacancies', path: '/employer/vacancies' },
    { icon: Users, label: ru ? 'Кандидаты' : 'Candidates', path: '/employer/candidates' },
    { icon: Sparkles, label: ru ? 'Рекомендации' : 'Recommendations', path: '/employer/recommendations' },
    { icon: Mail, label: ru ? 'Приглашения' : 'Invitations', path: '/employer/invitations', notifKey: 'invitations' as const },
    { icon: Hammer, label: ru ? 'Подработки' : 'Side Jobs', path: '/employer/side-jobs' },
    { icon: GraduationCap, label: ru ? 'Стажировка' : 'Internship', path: '/employer/internships' },
    { icon: CalendarDays, label: ru ? 'Календарь' : 'Calendar', path: '/employer/calendar' },
    { icon: Bot, label: ru ? 'Ассистент' : 'Assistant', path: '/employer/ai-chat' },
    { icon: HardDrive, label: ru ? 'Файлы' : 'Files', path: '/employer/files' },
  ]

  return (
    <aside className={cn(
      "fixed left-0 top-0 h-full bg-card border-r z-50 transition-all duration-300 hidden lg:flex flex-col",
      sidebarOpen ? "w-64" : "w-20"
    )}>
      <div className={cn(
        "border-b h-16 flex items-center",
        sidebarOpen ? "px-4 justify-between gap-2" : "justify-center",
      )}>
        {sidebarOpen ? (
          <>
            <div className="relative inline-flex items-end min-w-0">
              <Logo className="h-6 shrink-0" />
              <span className="text-[11px] text-muted-foreground whitespace-nowrap leading-none absolute -top-1.5 right-0 translate-x-full ml-0.5">
                {ru ? 'Работодатель' : 'Employer'}
              </span>
            </div>
            <button
              type="button"
              onClick={() => setSidebarOpen(false)}
              aria-label={ru ? 'Свернуть боковую панель' : 'Collapse sidebar'}
              className="group/toggle relative flex items-center justify-center w-10 h-10 rounded-2xl hover:bg-muted transition-all duration-200 shrink-0"
            >
              <PanelLeftClose
                className="w-[18px] h-[18px] text-muted-foreground opacity-0 scale-90 transition-all duration-200 group-hover/toggle:opacity-100 group-hover/toggle:scale-100 group-hover/toggle:text-foreground"
                strokeWidth={1.75}
              />
              <span className="pointer-events-none absolute top-full mt-2 right-0 whitespace-nowrap rounded-xl bg-foreground text-background px-3.5 py-2 text-[12px] font-medium opacity-0 -translate-y-1 group-hover/toggle:opacity-100 group-hover/toggle:translate-y-0 transition-all duration-150 shadow-lg z-50">
                {ru ? 'Свернуть боковую панель' : 'Collapse sidebar'}
              </span>
            </button>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label={ru ? 'Открыть боковую панель' : 'Open sidebar'}
            className="group relative flex items-center justify-center w-11 h-11"
          >
            <Logo icon className="h-6 transition-all duration-200 group-hover:opacity-0 group-hover:scale-90" />
            <span className="absolute inset-0 flex items-center justify-center rounded-2xl bg-muted border border-border/60 shadow-sm opacity-0 scale-90 transition-all duration-200 group-hover:opacity-100 group-hover:scale-100">
              <PanelLeftOpen className="w-[18px] h-[18px] text-foreground" strokeWidth={1.75} />
            </span>
            <span className="pointer-events-none absolute left-full ml-3 whitespace-nowrap rounded-xl bg-foreground text-background px-3.5 py-2 text-[12px] font-medium opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150 shadow-lg z-50">
              {ru ? 'Открыть боковую панель' : 'Open sidebar'}
            </span>
          </button>
        )}
      </div>

      <nav className="flex-1 py-6 px-3 space-y-2">
        {menuItems.map((item) => {
          const isActive = item.path === '/employer'
            ? location.pathname === '/employer'
            : location.pathname.startsWith(item.path)
          const hasNotif = item.notifKey === 'invitations'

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
              <item.icon className={cn("w-5 h-5 shrink-0", sidebarOpen && "mr-3")} />
              {sidebarOpen && <span className="font-medium">{item.label}</span>}
              {hasNotif && (unreadInvitations + unreadMessages) > 0 && (
                <span className={cn(
                  "flex items-center justify-center text-[10px] font-bold rounded-full min-w-[18px] h-[18px] px-1",
                  isActive
                    ? "bg-primary-foreground text-primary"
                    : "bg-red-500 dark:bg-yellow-500 text-white dark:text-black",
                  sidebarOpen ? "ml-auto" : "absolute -top-1 -right-1"
                )}>
                  {(unreadInvitations + unreadMessages) > 99 ? '99+' : unreadInvitations + unreadMessages}
                </span>
              )}
            </Link>
          )
        })}
      </nav>

    </aside>
  )
}
