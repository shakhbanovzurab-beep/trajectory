import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  Users,
  Briefcase,
  RefreshCw,
  Settings,
  PanelLeftClose,
  PanelLeftOpen,
  ArrowLeft,
  BarChart3,
  MessageSquare,
  Sun,
  Moon,
  Star,
  TrendingUp,
  Bot,
  Lightbulb,
  Mail,
  Hammer,
  GraduationCap,
  Video,
} from 'lucide-react'
import { useAppStore } from '@/src/lib/store'
import { cn } from '@/src/lib/utils'
import Logo from '@/src/components/layout/Logo'

const menuItems = [
  { icon: LayoutDashboard, label: 'Дашборд', path: '/admin' },
  { icon: Users, label: 'Пользователи', path: '/admin/users' },
  { icon: Briefcase, label: 'Вакансии', path: '/admin/vacancies' },
  { icon: MessageSquare, label: 'Сообщество', path: '/admin/channels' },
  { icon: Star, label: 'Отзывы', path: '/admin/reviews' },
  { icon: Hammer, label: 'Подработки', path: '/admin/side-jobs' },
  { icon: GraduationCap, label: 'Стажировка', path: '/admin/internships' },
  { icon: BarChart3, label: 'Аналитика', path: '/admin/analytics' },
  { icon: TrendingUp, label: 'Метрики', path: '/admin/metrics' },
  { icon: Bot, label: 'AI-аналитик', path: '/admin/ai-analyst' },
  { icon: Lightbulb, label: 'Гипотезы', path: '/admin/hypotheses' },
  { icon: Mail, label: 'Email', path: '/admin/email' },
  { icon: RefreshCw, label: 'Парсер', path: '/admin/parser' },
  { icon: Video, label: 'LiveKit', path: '/admin/livekit' },
  { icon: Settings, label: 'Настройки', path: '/admin/settings' },
]

export default function AdminSidebar() {
  const location = useLocation()
  const navigate = useNavigate()
  const { sidebarOpen, setSidebarOpen, logout, theme, setTheme } = useAppStore()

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
              <span className="text-[11px] text-muted-foreground whitespace-nowrap leading-none absolute -top-1.5 right-0 translate-x-full ml-0.5">Админ-панель</span>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
                className="flex items-center justify-center w-10 h-10 rounded-2xl text-muted-foreground hover:bg-muted hover:text-foreground transition-all duration-200"
                title={theme === 'dark' ? 'Светлая тема' : 'Тёмная тема'}
              >
                {theme === 'dark'
                  ? <Sun className="w-[18px] h-[18px]" strokeWidth={1.75} />
                  : <Moon className="w-[18px] h-[18px]" strokeWidth={1.75} />}
              </button>
              <button
                type="button"
                onClick={() => setSidebarOpen(false)}
                aria-label="Свернуть боковую панель"
                className="group/toggle relative flex items-center justify-center w-10 h-10 rounded-2xl hover:bg-muted transition-all duration-200"
              >
                <PanelLeftClose
                  className="w-[18px] h-[18px] text-muted-foreground opacity-0 scale-90 transition-all duration-200 group-hover/toggle:opacity-100 group-hover/toggle:scale-100 group-hover/toggle:text-foreground"
                  strokeWidth={1.75}
                />
                <span className="pointer-events-none absolute top-full mt-2 right-0 whitespace-nowrap rounded-xl bg-foreground text-background px-3.5 py-2 text-[12px] font-medium opacity-0 -translate-y-1 group-hover/toggle:opacity-100 group-hover/toggle:translate-y-0 transition-all duration-150 shadow-lg z-50">
                  Свернуть боковую панель
                </span>
              </button>
            </div>
          </>
        ) : (
          <button
            type="button"
            onClick={() => setSidebarOpen(true)}
            aria-label="Открыть боковую панель"
            className="group relative flex items-center justify-center w-11 h-11"
          >
            <Logo icon className="h-6 transition-all duration-200 group-hover:opacity-0 group-hover:scale-90" />
            <span className="absolute inset-0 flex items-center justify-center rounded-2xl bg-muted border border-border/60 shadow-sm opacity-0 scale-90 transition-all duration-200 group-hover:opacity-100 group-hover:scale-100">
              <PanelLeftOpen className="w-[18px] h-[18px] text-foreground" strokeWidth={1.75} />
            </span>
            <span className="pointer-events-none absolute left-full ml-3 whitespace-nowrap rounded-xl bg-foreground text-background px-3.5 py-2 text-[12px] font-medium opacity-0 translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-150 shadow-lg z-50">
              Открыть боковую панель
            </span>
          </button>
        )}
      </div>

      <nav className="flex-1 py-6 px-3 space-y-2 overflow-y-auto">
        {menuItems.map((item) => {
          const isActive = item.path === '/admin'
            ? location.pathname === '/admin'
            : location.pathname.startsWith(item.path)
          return (
            <Link
              key={item.path}
              to={item.path}
              className={cn(
                "flex items-center px-3 py-2 rounded-md transition-colors group",
                isActive
                  ? "bg-primary text-primary-foreground"
                  : "hover:bg-accent hover:text-accent-foreground text-muted-foreground"
              )}
            >
              <item.icon className={cn("w-5 h-5 shrink-0", sidebarOpen && "mr-3")} />
              {sidebarOpen && <span className="font-medium">{item.label}</span>}
            </Link>
          )
        })}
      </nav>

      <div className="px-3 pb-3">
        <button
          onClick={() => { logout(); navigate('/login') }}
          className={cn(
            "flex items-center px-3 py-2 rounded-md transition-colors w-full text-destructive dark:text-yellow-400 hover:bg-accent hover:text-destructive dark:hover:text-yellow-400",
          )}
        >
          <ArrowLeft className={cn("w-5 h-5 shrink-0", sidebarOpen && "mr-3")} />
          {sidebarOpen && <span className="font-medium text-sm">Выйти</span>}
        </button>
      </div>

    </aside>
  )
}
