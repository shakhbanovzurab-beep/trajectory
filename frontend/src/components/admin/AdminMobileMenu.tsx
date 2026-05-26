import { useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import {
  LayoutDashboard,
  Users,
  Briefcase,
  GraduationCap,
  MessageSquare,
  Star,
  BarChart3,
  RefreshCw,
  Settings,
  MoreHorizontal,
  X,
  ArrowLeft,
  TrendingUp,
  Bot,
  Lightbulb,
  Mail,
} from 'lucide-react'
import { useAppStore } from '@/src/lib/store'
import { cn } from '@/src/lib/utils'
import { LazyMotion, domAnimation, m, AnimatePresence } from 'motion/react'

const tabs = [
  { icon: LayoutDashboard, label: 'Главная', path: '/admin' },
  { icon: Users, label: 'Пользователи', path: '/admin/users' },
  { icon: Briefcase, label: 'Вакансии', path: '/admin/vacancies' },
  { icon: BarChart3, label: 'Аналитика', path: '/admin/analytics' },
]

const moreItems = [
  { icon: MessageSquare, label: 'Сообщество', path: '/admin/channels' },
  { icon: Star, label: 'Отзывы', path: '/admin/reviews' },
  { icon: TrendingUp, label: 'Метрики', path: '/admin/metrics' },
  { icon: Bot, label: 'AI-аналитик', path: '/admin/ai-analyst' },
  { icon: Lightbulb, label: 'Гипотезы', path: '/admin/hypotheses' },
  { icon: Mail, label: 'Email', path: '/admin/email' },
  { icon: GraduationCap, label: 'Стажировка', path: '/admin/internships' },
  { icon: GraduationCap, label: 'Обучение', path: '/admin/courses' },
  { icon: RefreshCw, label: 'Парсер', path: '/admin/parser' },
  { icon: Settings, label: 'Настройки', path: '/admin/settings' },
]

export default function AdminMobileMenu() {
  const location = useLocation()
  const navigate = useNavigate()
  const { logout } = useAppStore()
  const [moreOpen, setMoreOpen] = useState(false)

  const isTabActive = (path: string) =>
    path === '/admin' ? location.pathname === '/admin' : location.pathname.startsWith(path)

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
            return (
              <Link
                key={tab.path}
                to={tab.path}
                className={cn(
                  "flex-1 flex flex-col items-center justify-center py-2 relative transition-colors",
                  active ? "text-primary" : "text-muted-foreground"
                )}
              >
                <tab.icon className="size-5" />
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
            <span className="text-[10px] mt-0.5 font-medium">Ещё</span>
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
                  <h3 className="font-semibold text-base">Ещё</h3>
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
                    Выйти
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
