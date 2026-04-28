import { useState, useEffect } from 'react'
import { useNavigate } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { Button } from '@/src/components/ui/button'
import { useAppStore } from '@/src/lib/store'
import { api, DashboardStats } from '@/src/lib/api'
import {
  AreaChart, Area, XAxis, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell,
} from '@/src/lib/charts'
import {
  BarChart3, Search, Brain, TrendingUp, MessageSquare, Video,
  Zap, ArrowRight, UserPlus, Settings, Sun, Moon,
} from 'lucide-react'

type Lang = 'ru' | 'en'
type Translations = typeof T['ru']

const T = {
  ru: {
    login: 'Войти',
    register: 'Создать аккаунт',
    badge: 'Аналитика рынка Data Science в реальном времени',
    heroTitle1: 'Твой компас',
    heroTitle2: 'в мире Data Science',
    heroDesc: 'Аналитика доходов по навыкам и городам. Закрытое сообщество. Персональные рекомендации под ваше резюме. Тренажёр собеседований для серьёзных карьерных шагов.',
    ctaStart: 'Создать аккаунт',
    ctaLearn: 'Узнать больше',
    liveLabel: '',
    featuresTitle: 'Всё для вашей карьеры в Data',
    featuresDesc: 'Инструменты для понимания рынка, поиска работы и прокачки навыков.',
    features: [
      { title: 'Дашборд рынка', desc: 'KPI-метрики, зарплаты, тренды и распределение вакансий по вашему направлению' },
      { title: 'Умный поиск', desc: '6000+ вакансий российских и зарубежных компаний — с фильтрами по зарплате, опыту, городу и технологиям' },
      { title: 'Рекомендации', desc: 'Загрузите резюме — система найдёт вакансии, которые лучше всего подходят вашему профилю' },
      { title: 'Тренажёр интервью', desc: 'Интерактивная практика прохождения технических собеседований: сессии live coding и устная работа над вопросами с предоставлением обратной связи' },
      { title: 'Аналитика зарплат', desc: 'Сравнивайте зарплаты по навыкам, городам и опыту — знайте свою рыночную стоимость' },
      { title: 'AI-Ассистент', desc: 'Задавайте вопросы о рынке — ассистент отвечает на основе актуальных данных' },
    ],
    stepsTitle: 'Как это работает',
    stepsDesc: 'Три простых шага к пониманию рынка',
    steps: [
      { title: 'Создайте профиль', desc: 'Укажите направление, навыки и опыт работы' },
      { title: 'Анализируем рынок', desc: 'Trajectory подбирает данные и вакансии под ваш профиль' },
      { title: 'Получайте инсайты', desc: 'Рекомендации, аналитика и тренды для карьерных решений' },
    ],
    ctaTitle: 'Готовы узнать свой рынок?',
    ctaDesc: 'Присоединяйтесь и получите доступ к актуальной аналитике рынка Data Science',
    footer: 'Аналитика рынка Data Science.',
    ctaMicro: '',
    forEmployers: 'Вы работодатель?',
    forEmployersLink: 'Разместить вакансии →',
    pricingTitle: 'Простые тарифы',
    pricingSubtitle: 'Базовый доступ — бесплатно навсегда. Pro — для серьёзных карьерных шагов.',
    pricing: {
      free: {
        name: 'Бесплатно',
        price: '₽0',
        per: 'навсегда',
        features: [
          'Актуальные вакансии DS / ML',
          'Аналитика рынка (зарплаты, тренды)',
          'Рекомендации',
          'AI-Ассистент',
        ],
        cta: 'Создать аккаунт',
      },
      pro: {
        name: 'Pro',
        per: '/мес',
        badge: 'Популярный',
        features: [
          'Всё из бесплатной версии',
          'Закрытое профессиональное сообщество',
          'Тренажёр собеседований',
          'Уведомления по сохранённым поискам',
          'Доступ к закрытым вакансиям',
          'Книги по закупочным ценам от издательства',
        ],
        cta: 'Попробовать Pro',
      },
      annual: {
        name: 'Pro Годовой',
        per: '/год',
        saveLabel: (amount: string) => `Экономия ${amount}`,
        features: (monthly: string, pro: string) => [
          'Всё из Pro',
          `${monthly} в месяц вместо ${pro}`,
          'Приоритетная поддержка',
          'Ранний доступ к новым функциям',
        ],
        cta: 'Выбрать годовой',
      },
    },
    cookieText: 'Мы используем на сайте куки. В интернете без них никак.',
    cookiePre: 'Мы используем на сайте ',
    cookieLink: 'куки',
    cookiePost: '. В интернете без них никак',
    cookieAccept: 'Согласен',
    totalVacancies: 'Всего вакансий',
    avgSalary: 'Средняя зарплата',
    topSkill: 'Топ навык',
    newThisWeek: 'Новые за неделю',
    byDirection: 'Распределение по направлениям',
    trend30: 'Тренд новых вакансий (30 дней)',
    loading: 'Загрузка данных...',
  },
  en: {
    login: 'Sign in',
    register: 'Create account',
    badge: 'Data Science job market analytics in real time',
    heroTitle1: 'Your compass',
    heroTitle2: 'in the Data Science world',
    heroDesc: 'Income analytics by skills and cities. Closed community. Personalized recommendations for your resume. Interview trainer for serious career moves.',
    ctaStart: 'Create account',
    ctaLearn: 'Learn more',
    liveLabel: '',
    featuresTitle: 'Everything for your Data career',
    featuresDesc: 'Tools to understand the market, find a job, and level up your skills.',
    features: [
      { title: 'Market Dashboard', desc: 'KPI metrics, salaries, trends and vacancy distribution for your direction' },
      { title: 'Smart Search', desc: '6000+ vacancies from Russian and international companies — filtered by salary, experience, city, and technologies' },
      { title: 'Recommendations', desc: 'Upload your resume — the system finds vacancies that best match your profile' },
      { title: 'Interview Trainer', desc: 'Voice practice, live coding and technical questions with feedback and scoring for each answer' },
      { title: 'Salary Analytics', desc: 'Compare salaries by skill, city, and experience — know your market value' },
      { title: 'AI Assistant', desc: 'Ask questions about the market — the assistant answers using real vacancy data' },
    ],
    stepsTitle: 'How it works',
    stepsDesc: 'Three simple steps to understand the market',
    steps: [
      { title: 'Create your profile', desc: 'Set your direction, skills and experience' },
      { title: 'We analyze the market', desc: 'Trajectory picks data and vacancies tailored to you' },
      { title: 'Get insights', desc: 'Recommendations, analytics and trends for career decisions' },
    ],
    ctaTitle: 'Ready to explore your market?',
    ctaDesc: 'Join Trajectory and get access to up-to-date Data Science market analytics',
    footer: 'Data Science market analytics.',
    ctaMicro: '',
    forEmployers: 'Are you an employer?',
    forEmployersLink: 'Post jobs →',
    pricingTitle: 'Simple pricing',
    pricingSubtitle: 'Basic access — free forever. Pro — for serious career moves.',
    pricing: {
      free: {
        name: 'Free',
        price: '$0',
        per: 'forever',
        features: [
          'Latest DS / ML jobs',
          'Market analytics (salaries, trends)',
          'Recommendations',
          'AI Assistant',
        ],
        cta: 'Create account',
      },
      pro: {
        name: 'Pro',
        per: '/mo',
        badge: 'Popular',
        features: [
          'Everything in Free',
          'Private professional community',
          'Interview trainer',
          'Alerts for saved searches',
          'Access to private jobs',
          'Books at publisher wholesale prices',
        ],
        cta: 'Try Pro',
      },
      annual: {
        name: 'Pro Annual',
        per: '/yr',
        saveLabel: (amount: string) => `Save ${amount}`,
        features: (monthly: string, pro: string) => [
          'Everything in Pro',
          `${monthly} per month instead of ${pro}`,
          'Priority support',
          'Early access to new features',
        ],
        cta: 'Choose annual',
      },
    },
    cookieText: 'We use cookies. That\'s just how the internet works.',
    cookiePre: 'We use ',
    cookieLink: 'cookies',
    cookiePost: '. That\'s just how the internet works',
    cookieAccept: 'Got it',
    totalVacancies: 'Total vacancies',
    avgSalary: 'Avg salary',
    topSkill: 'Top skill',
    newThisWeek: 'This week',
    byDirection: 'Distribution by direction',
    trend30: 'New vacancies trend (30 days)',
    loading: 'Loading data...',
  },
}

const FEATURE_ICONS = [BarChart3, Search, Brain, Video, TrendingUp, MessageSquare]

const FEATURE_STYLES = [
  { color: 'text-blue-500', bg: 'bg-blue-500/10', border: 'border-blue-500/20' },
  { color: 'text-emerald-500', bg: 'bg-emerald-500/10', border: 'border-emerald-500/20' },
  { color: 'text-purple-500', bg: 'bg-purple-500/10', border: 'border-purple-500/20' },
  { color: 'text-orange-500', bg: 'bg-orange-500/10', border: 'border-orange-500/20' },
  { color: 'text-pink-500', bg: 'bg-pink-500/10', border: 'border-pink-500/20' },
  { color: 'text-cyan-500', bg: 'bg-cyan-500/10', border: 'border-cyan-500/20' },
]

const STEP_ICONS = [UserPlus, Settings, Zap]

const PIE_COLORS = [
  '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899',
  '#06b6d4', '#f97316', '#14b8a6', '#e11d48', '#6366f1',
]

// ─── Mini chart components ───────────────────────────────────────────────────

function MiniDonut({ data }: { data: { name: string; value: number }[] }) {
  const top = data.slice(0, 10)
  return (
    <ResponsiveContainer width="100%" height={220}>
      <PieChart>
        <Pie
          data={top}
          cx="50%"
          cy="50%"
          innerRadius={52}
          outerRadius={82}
          paddingAngle={2}
          dataKey="value"
          animationBegin={0}
          animationDuration={600}
        >
          {top.map((item, i) => (
            <Cell key={item.name} fill={PIE_COLORS[i % PIE_COLORS.length]} />
          ))}
        </Pie>
        <Tooltip
          contentStyle={{
            backgroundColor: 'hsl(var(--card))',
            borderColor: 'hsl(var(--border))',
            borderRadius: '6px',
            fontSize: '10px',
          }}
        />
      </PieChart>
    </ResponsiveContainer>
  )
}

function MiniTrend({ data }: { data: { date: string; count: number }[] }) {
  const recent = data.slice(-20)
  return (
    <ResponsiveContainer width="100%" height={220}>
      <AreaChart data={recent}>
        <defs>
          <linearGradient id="lp-area-grad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="#8b5cf6" stopOpacity={0.35} />
            <stop offset="95%" stopColor="#8b5cf6" stopOpacity={0} />
          </linearGradient>
        </defs>
        <XAxis dataKey="date" hide />
        <Tooltip
          contentStyle={{
            backgroundColor: 'hsl(var(--card))',
            borderColor: 'hsl(var(--border))',
            borderRadius: '6px',
            fontSize: '10px',
          }}
        />
        <Area
          type="monotone"
          dataKey="count"
          stroke="#8b5cf6"
          strokeWidth={2}
          fill="url(#lp-area-grad)"
          dot={false}
          animationBegin={0}
          animationDuration={800}
        />
      </AreaChart>
    </ResponsiveContainer>
  )
}

// ─── Dashboard preview sub-components ───────────────────────────────────────

interface KpiCardProps {
  title: string
  value: string
  desc: string
  colorClass: string
}

function KpiMiniCard({ title, value, desc, colorClass }: KpiCardProps) {
  return (
    <div className="bg-background/60 border border-border/50 rounded-lg p-3.5 min-w-0">
      <p className="text-xs text-muted-foreground truncate leading-tight">{title}</p>
      <p className={`text-lg sm:text-xl font-bold mt-1 ${colorClass} leading-tight truncate`}>{value}</p>
      <p className="text-[10px] text-muted-foreground/60 mt-0.5 truncate">{desc}</p>
    </div>
  )
}

function PreviewKpis({ stats, t }: { stats: DashboardStats; t: Translations }) {
  const cards: KpiCardProps[] = [
    { title: t.totalVacancies, value: stats.totalVacancies.toLocaleString(), desc: 'DS / ML', colorClass: 'text-blue-500' },
    { title: t.avgSalary, value: `${Math.round(stats.avgSalary / 1000)}к ₽`, desc: 'net', colorClass: 'text-emerald-500' },
    { title: t.topSkill, value: stats.mostDemandedSkill, desc: '★ #1', colorClass: 'text-amber-500' },
    { title: t.newThisWeek, value: `+${stats.newThisWeek}`, desc: '↑', colorClass: 'text-purple-500' },
  ]
  return (
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-2.5">
      {cards.map((c) => (
        <KpiMiniCard key={c.title} {...c} />
      ))}
    </div>
  )
}

function PreviewCharts({ stats, t }: { stats: DashboardStats; t: Translations }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
      <div className="bg-background/60 border border-border/50 rounded-lg p-2.5">
        <p className="text-[10px] font-medium text-muted-foreground mb-1 truncate">{t.byDirection}</p>
        <MiniDonut data={stats.directionDistribution} />
      </div>
      <div className="bg-background/60 border border-border/50 rounded-lg p-2.5">
        <p className="text-[10px] font-medium text-muted-foreground mb-1 truncate">{t.trend30}</p>
        <MiniTrend data={stats.dailyTrend} />
      </div>
    </div>
  )
}

function PreviewSkeleton() {
  return (
    <div className="space-y-2.5">
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        {['kpi-a', 'kpi-b', 'kpi-c', 'kpi-d'].map((id) => (
          <div key={id} className="h-[72px] rounded-lg bg-muted/40 animate-pulse" />
        ))}
      </div>
      <div className="grid grid-cols-2 gap-2.5">
        <div className="h-[248px] rounded-lg bg-muted/40 animate-pulse" />
        <div className="h-[248px] rounded-lg bg-muted/40 animate-pulse" />
      </div>
    </div>
  )
}

function BrowserChrome() {
  return (
    <div className="bg-muted/50 border-b border-border/50 px-3 py-2.5 flex items-center gap-3 shrink-0">
      <div className="flex gap-1.5 shrink-0">
        <span className="w-3 h-3 rounded-full bg-red-500/70" />
        <span className="w-3 h-3 rounded-full bg-yellow-500/70" />
        <span className="w-3 h-3 rounded-full bg-green-500/70" />
      </div>
      <div className="flex-1 min-w-0 bg-background/60 rounded-md px-3 py-1 text-[11px] text-muted-foreground truncate">
        trajectory.tech/dashboard
      </div>
      <div className="flex items-center gap-1.5 text-[11px] text-emerald-500 font-semibold shrink-0">
        <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
        LIVE
      </div>
    </div>
  )
}

// ─── Main section components ─────────────────────────────────────────────────

interface LivePreviewProps {
  stats: DashboardStats | undefined
  loading: boolean
  t: Translations
}

function LivePreview({ stats, loading, t }: LivePreviewProps) {
  return (
    <div className="relative w-full">
      <div className="absolute -inset-6 bg-gradient-to-br from-blue-500/15 via-purple-500/10 to-transparent blur-3xl rounded-3xl pointer-events-none" />
      <div className="relative rounded-xl border border-border/60 bg-card/60 backdrop-blur-sm overflow-hidden shadow-2xl ring-1 ring-white/5">
        <BrowserChrome />
        <div className="p-3">
          {loading || !stats
            ? <PreviewSkeleton />
            : (
              <>
                <PreviewKpis stats={stats} t={t} />
                <PreviewCharts stats={stats} t={t} />
              </>
            )}
        </div>
      </div>
    </div>
  )
}

interface NavBarProps {
  theme: string
  lang: Lang
  t: Translations
  toggleTheme: () => void
  toggleLang: () => void
  navigate: (path: string) => void
}

function NavBar({ theme, lang, t, toggleTheme, toggleLang, navigate }: NavBarProps) {
  return (
    <header>
      <nav
        aria-label="Main navigation"
        className="fixed top-0 left-0 right-0 z-50 bg-background/80 backdrop-blur-md border-b border-border/60"
      >
        <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
          <img
            src={theme === 'dark' ? '/logo-white.svg' : '/logo-black.svg'}
            alt="Trajectory"
            className="h-7"
          />
          <div className="flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              className="h-9 w-9"
              onClick={toggleLang}
              title={lang === 'ru' ? 'Switch to English' : 'Переключить на русский'}
            >
              <span className="text-xs font-bold">{lang === 'ru' ? 'EN' : 'RU'}</span>
            </Button>
            <Button variant="ghost" size="icon" className="h-9 w-9" onClick={toggleTheme}>
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </Button>
            <Button
              variant="ghost"
              size="sm"
              className="hidden sm:flex ml-1"
              onClick={() => navigate('/login')}
            >
              {t.login}
            </Button>
            <Button size="sm" className="ml-1" onClick={() => navigate('/login?register=true')}>
              {t.register}
            </Button>
          </div>
        </div>
      </nav>
    </header>
  )
}

interface HeroProps {
  t: Translations
  navigate: (path: string) => void
  stats: DashboardStats | undefined
  loading: boolean
}

function HeroSection({ t, navigate, stats, loading }: HeroProps) {
  const scrollToFeatures = () => {
    document.getElementById('features')?.scrollIntoView({ behavior: 'smooth' })
  }

  return (
    <section aria-label="Hero" className="relative pt-28 pb-16 sm:pt-32 sm:pb-24 px-4 overflow-hidden">
      <div className="absolute top-0 left-1/4 w-[500px] h-[500px] bg-blue-500/8 rounded-full blur-3xl pointer-events-none" />
      <div className="absolute top-10 right-1/4 w-[400px] h-[400px] bg-purple-500/8 rounded-full blur-3xl pointer-events-none" />
      <div className="max-w-7xl mx-auto">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-10 xl:gap-16 items-center">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-500/10 text-blue-500 text-sm font-medium mb-6 border border-blue-500/20">
              <Zap className="w-3.5 h-3.5 shrink-0" />
              <span>{t.badge}</span>
            </div>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-extrabold tracking-tight mb-5 leading-tight">
              {t.heroTitle1}
              <br />
              <span className="text-blue-500">
                {t.heroTitle2}
              </span>
            </h1>
            <p className="text-base sm:text-lg text-muted-foreground mb-8 max-w-lg leading-relaxed">
              {t.heroDesc}
            </p>
            <div className="flex flex-col sm:flex-row gap-3">
              <Button
                size="lg"
                className="text-base px-7 h-12 shadow-lg shadow-blue-500/20 hover:shadow-blue-500/30 transition-shadow"
                onClick={() => navigate('/login?register=true')}
              >
                {t.ctaStart}
                <ArrowRight className="w-5 h-5 ml-2" />
              </Button>
              <Button
                size="lg"
                variant="outline"
                className="text-base px-7 h-12"
                onClick={scrollToFeatures}
              >
                {t.ctaLearn}
              </Button>
            </div>
            {t.ctaMicro && <p className="text-xs text-muted-foreground mt-4">{t.ctaMicro}</p>}
            {t.liveLabel && (
              <p className="text-xs text-muted-foreground mt-2 flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse shrink-0" />
                {t.liveLabel}
              </p>
            )}
          </div>
          <div className="w-full">
            <LivePreview stats={stats} loading={loading} t={t} />
          </div>
        </div>
      </div>
    </section>
  )
}

function FeaturesSection({ t, vacCount }: { t: Translations; vacCount?: string }) {
  const features = vacCount
    ? t.features.map((f, i) => i === 1 ? { ...f, desc: f.desc.replace('6000+', vacCount) } : f)
    : t.features
  return (
    <section id="features" aria-label="Features" className="py-20 px-4">
      <div className="max-w-6xl mx-auto">
        <div className="text-center mb-14">
          <h2 className="text-3xl sm:text-4xl font-bold mb-4">{t.featuresTitle}</h2>
          <p className="text-muted-foreground text-lg max-w-xl mx-auto">{t.featuresDesc}</p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {features.map((f, i) => {
            const Icon = FEATURE_ICONS[i]
            const style = FEATURE_STYLES[i]
            return (
              <article
                key={f.title}
                className="rounded-xl border border-border/60 bg-card/40 hover:bg-card/70 hover:border-border transition-all hover:shadow-lg p-6"
              >
                <div className={`w-11 h-11 rounded-xl ${style.bg} border ${style.border} flex items-center justify-center mb-4`}>
                  <Icon className={`w-5 h-5 ${style.color}`} />
                </div>
                <h3 className="text-base font-semibold mb-2">{f.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{f.desc}</p>
              </article>
            )
          })}
        </div>
      </div>
    </section>
  )
}

function HowItWorksSection({ t }: { t: Translations }) {
  return (
    <section aria-label="How it works" className="py-20 px-4 bg-muted/20 border-y border-border/50">
      <div className="max-w-4xl mx-auto">
        <div className="text-center mb-14">
          <h2 className="text-3xl sm:text-4xl font-bold mb-4">{t.stepsTitle}</h2>
          <p className="text-muted-foreground text-lg">{t.stepsDesc}</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {t.steps.map((step, i) => {
            const Icon = STEP_ICONS[i]
            const num = String(i + 1).padStart(2, '0')
            return (
              <div key={step.title} className="text-center">
                <div className="w-14 h-14 rounded-2xl bg-blue-500/10 border border-blue-500/20 flex items-center justify-center mx-auto mb-4">
                  <Icon className="w-7 h-7 text-blue-500" />
                </div>
                <span className="text-xs font-bold text-blue-500 tracking-widest">{num}</span>
                <h3 className="text-base font-semibold mt-1.5 mb-2">{step.title}</h3>
                <p className="text-sm text-muted-foreground leading-relaxed">{step.desc}</p>
              </div>
            )
          })}
        </div>
      </div>
    </section>
  )
}

interface CtaSectionProps {
  t: Translations
  navigate: (path: string) => void
}

function CtaSection({ t, navigate }: CtaSectionProps) {
  return (
    <section aria-label="Call to action" className="py-20 px-4 relative overflow-hidden">
      <div className="absolute inset-0 bg-gradient-to-br from-blue-500/5 via-transparent to-purple-500/5 pointer-events-none" />
      <div className="absolute top-0 left-1/2 -translate-x-1/2 w-[500px] h-[250px] bg-blue-500/10 blur-3xl rounded-full pointer-events-none" />
      <div className="max-w-3xl mx-auto text-center relative">
        <h2 className="text-3xl sm:text-4xl font-bold mb-4">{t.ctaTitle}</h2>
        <p className="text-muted-foreground text-lg mb-8 max-w-xl mx-auto">{t.ctaDesc}</p>
        <Button
          size="lg"
          className="text-base px-8 h-12 shadow-lg shadow-blue-500/20"
          onClick={() => navigate('/login?register=true')}
        >
          {t.ctaStart}
          <ArrowRight className="w-5 h-5 ml-2" />
        </Button>
      </div>
    </section>
  )
}

interface FooterProps {
  t: Translations
  theme: string
}

function FooterSection({ t, theme }: FooterProps) {
  return (
    <footer className="border-t border-border/50 py-8 px-4">
      <div className="max-w-6xl mx-auto flex flex-col gap-6">
        <div className="flex flex-col sm:flex-row items-center justify-between gap-4">
          <img
            src={theme === 'dark' ? '/logo-white.svg' : '/logo-black.svg'}
            alt="Trajectory"
            className="h-6"
          />
          <div className="flex items-center gap-4 text-sm text-muted-foreground">
            <span>{t.forEmployers}</span>
            <a href="/employers" className="text-blue-500 hover:underline font-medium">{t.forEmployersLink}</a>
          </div>
          <p className="text-sm text-muted-foreground">
            &copy; {new Date().getFullYear()} Trajectory. {t.footer}
          </p>
        </div>
        <nav className="flex flex-wrap items-center justify-center gap-x-4 gap-y-2 text-xs text-muted-foreground border-t border-border/30 pt-4">
          <a href="/legal/privacy" className="hover:text-primary transition-colors">Политика конфиденциальности</a>
          <a href="/legal/terms" className="hover:text-primary transition-colors">Пользовательское соглашение</a>
          <a href="/legal/consent" className="hover:text-primary transition-colors">Согласие на обработку ПДн</a>
          <a href="/legal/cookies" className="hover:text-primary transition-colors">Cookies</a>
        </nav>
      </div>
    </footer>
  )
}

interface CookieBannerProps {
  t: Translations
  onAccept: () => void
}

function CookieBanner({ t, onAccept }: CookieBannerProps) {
  return (
    <div className="fixed bottom-4 left-4 right-4 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 z-50">
      <div className="flex items-center gap-3 sm:gap-4 px-4 sm:px-6 py-3 rounded-2xl sm:rounded-full bg-muted/90 backdrop-blur-sm shadow-lg border border-border/40">
        <p className="text-xs sm:text-sm text-muted-foreground">
          {t.cookiePre}
          <a href="/legal/cookies" className="text-primary hover:underline">
            {t.cookieLink}
          </a>
          {t.cookiePost}
        </p>
        <Button size="sm" className="rounded-full px-4 sm:px-5 shrink-0 text-xs sm:text-sm" onClick={onAccept}>
          {t.cookieAccept}
        </Button>
      </div>
    </div>
  )
}

// ─── Pricing ─────────────────────────────────────────────────────────────────

function fmtPrice(n: number): string {
  return n.toLocaleString('ru-RU') + ' ₽'
}

function buildPricingPlans(proPrice: number, annualPrice: number, t: Translations) {
  const monthlyFromAnnual = Math.round(annualPrice / 12)
  const saving = proPrice * 12 - annualPrice
  const p = t.pricing
  return [
    {
      key: 'free',
      name: p.free.name,
      price: p.free.price,
      per: p.free.per,
      badge: null as string | null,
      save: null as string | null,
      highlight: false,
      features: p.free.features,
      cta: p.free.cta,
    },
    {
      key: 'pro',
      name: p.pro.name,
      price: fmtPrice(proPrice),
      per: p.pro.per,
      badge: p.pro.badge,
      save: null,
      highlight: true,
      features: p.pro.features,
      cta: p.pro.cta,
    },
    {
      key: 'annual',
      name: p.annual.name,
      price: fmtPrice(annualPrice),
      per: p.annual.per,
      badge: null,
      save: saving > 0 ? p.annual.saveLabel(fmtPrice(saving)) : null,
      highlight: false,
      features: p.annual.features(fmtPrice(monthlyFromAnnual), fmtPrice(proPrice)),
      cta: p.annual.cta,
    },
  ]
}

function PricingSection({
  t, navigate, token,
}: {
  t: Translations
  navigate: (path: string) => void
  token: string | null
}) {
  const [paying, setPaying] = useState<string | null>(null)
  const { data: planData } = useQuery({
    queryKey: ['payment-plans'],
    queryFn: () => fetch('/api/payments/plans').then((r) => r.json()),
    staleTime: 60_000,
  })
  const plans = planData?.pro && planData?.annual
    ? buildPricingPlans(planData.pro.price, planData.annual.price, t)
    : buildPricingPlans(990, 7900, t)

  const handlePlanClick = async (planKey: string) => {
    if (planKey === 'free') { navigate('/login'); return }
    if (!token) { navigate('/login'); return }
    setPaying(planKey)
    try {
      const r = await fetch('/api/payments/init', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ plan: planKey }),
      })
      const data = await r.json()
      if (!r.ok) throw new Error(data?.detail || 'Ошибка')
      const { safeRedirect } = await import('@/src/lib/utils')
      safeRedirect(data.payment_url)
    } catch {
      setPaying(null)
      navigate('/login')
    }
  }

  return (
    <section id="pricing" aria-label="Pricing" className="py-20 px-4">
      <div className="max-w-6xl mx-auto">
        <div className="text-center mb-14">
          <h2 className="text-3xl sm:text-4xl font-bold mb-4">{t.pricingTitle}</h2>
          <p className="text-muted-foreground text-lg max-w-xl mx-auto">{t.pricingSubtitle}</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
          {plans.map((plan) => (
            <div
              key={plan.key}
              className={`rounded-2xl border p-7 flex flex-col gap-5 relative ${
                plan.highlight
                  ? 'border-blue-500 bg-blue-500/5 shadow-xl shadow-blue-500/10'
                  : 'border-border/60 bg-card/40'
              }`}
            >
              {plan.badge && (
                <span className="absolute -top-3 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-blue-500 text-white text-xs font-semibold">
                  {plan.badge}
                </span>
              )}
              <div>
                <p className="text-sm font-medium text-muted-foreground mb-1">{plan.name}</p>
                <div className="flex items-end gap-1">
                  <span className="text-4xl font-extrabold">{plan.price}</span>
                  <span className="text-muted-foreground text-sm mb-1">{plan.per}</span>
                </div>
                {plan.save && (
                  <span className="inline-block mt-1 text-xs font-medium text-emerald-500 bg-emerald-500/10 px-2 py-0.5 rounded-full">
                    {plan.save}
                  </span>
                )}
              </div>
              <ul className="space-y-2.5 flex-1">
                {plan.features.map((f) => (
                  <li key={f} className="flex items-start gap-2 text-sm">
                    <span className="text-emerald-500 mt-0.5 shrink-0">✓</span>
                    <span className="text-muted-foreground">{f}</span>
                  </li>
                ))}
              </ul>
              <Button
                className="w-full"
                variant={plan.highlight ? 'default' : 'outline'}
                disabled={paying === plan.key}
                onClick={() => handlePlanClick(plan.key)}
              >
                {paying === plan.key ? 'Переход к оплате…' : plan.cta}
              </Button>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

// ─── Root component ──────────────────────────────────────────────────────────

export default function Landing() {
  const navigate = useNavigate()
  const { theme, setTheme, token } = useAppStore()
  const [lang, setLang] = useState<Lang>(() => (localStorage.getItem('trajectory-lang') as Lang) || 'ru')
  const [cookieAccepted, setCookieAccepted] = useState(
    () => localStorage.getItem('trajectory-cookie-accepted') === 'true',
  )

  const t = T[lang]

  useEffect(() => {
    localStorage.setItem('trajectory-lang', lang)
    document.documentElement.lang = lang
    document.title = lang === 'ru'
      ? 'Trajectory — Аналитика рынка Data Science | Вакансии, зарплаты, навыки'
      : 'Trajectory — Data Science Job Market Analytics | Vacancies, Salaries, Skills'
  }, [lang])

  const { data: stats, isLoading } = useQuery({
    queryKey: ['landing-stats'],
    queryFn: () => api.getStats(),
    staleTime: 5 * 60 * 1000,
    refetchInterval: 30 * 1000,
    refetchOnWindowFocus: false,
  })

  const totalVacancies = stats?.totalVacancies
  useEffect(() => {
    const count = totalVacancies ? `${totalVacancies.toLocaleString('ru')}+` : '6000+'
    const metaDesc = document.querySelector('meta[name="description"]')
    if (metaDesc) {
      metaDesc.setAttribute('content', lang === 'ru'
        ? `Trajectory — платформа аналитики рынка Data Science. Анализ ${count} вакансий, зарплат, навыков. AI-рекомендации, тренажёр интервью, чат-ассистент.`
        : `Trajectory — Data Science market analytics platform. ${count} vacancies, salaries, skills. AI recommendations, interview trainer, chat assistant.`,
      )
    }
  }, [lang, totalVacancies])

  const acceptCookies = () => {
    setCookieAccepted(true)
    localStorage.setItem('trajectory-cookie-accepted', 'true')
  }

  const toggleTheme = () => setTheme(theme === 'dark' ? 'light' : 'dark')
  const toggleLang = () => setLang(lang === 'ru' ? 'en' : 'ru')

  return (
    <div className="min-h-screen bg-background text-foreground">
      <NavBar
        theme={theme}
        lang={lang}
        t={t}
        toggleTheme={toggleTheme}
        toggleLang={toggleLang}
        navigate={navigate}
      />
      <main>
        <HeroSection t={t} navigate={navigate} stats={stats} loading={isLoading} />
        <FeaturesSection t={t} vacCount={stats?.totalVacancies ? `${stats.totalVacancies.toLocaleString('ru')}+` : undefined} />
        <PricingSection t={t} navigate={navigate} token={token} />
        <HowItWorksSection t={t} />
        <CtaSection t={t} navigate={navigate} />
      </main>
      <FooterSection t={t} theme={theme} />
      {!cookieAccepted && <CookieBanner t={t} onAccept={acceptCookies} />}
    </div>
  )
}
