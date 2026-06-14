import { Link, useNavigate } from 'react-router-dom'
import { Button } from '@/src/components/ui/button'
import { ArrowRight, Users, Brain, BarChart3, Zap, Clock, CheckCircle } from 'lucide-react'
import { useSeoMeta } from '@/src/hooks/useSeoMeta'

// ─── Static data ──────────────────────────────────────────────────────────────

const FEATURES = [
  {
    icon: Users,
    title: 'База кандидатов DS / ML',
    desc: 'Специалисты Data Science, ML Engineering, Data Analytics и других направлений — с загруженными резюме и заполненными профилями.',
    color: 'text-blue-500',
    bg: 'bg-blue-500/10',
  },
  {
    icon: Brain,
    title: 'AI-скоринг кандидатов',
    desc: 'Алгоритм на основе DeepSeek анализирует резюме и оценивает соответствие каждого кандидата вашей вакансии — без ручного скрининга.',
    color: 'text-purple-500',
    bg: 'bg-purple-500/10',
  },
  {
    icon: BarChart3,
    title: 'Аналитика рынка DS',
    desc: 'Видите среднюю зарплату по вашему стеку, конкуренцию среди работодателей и сколько кандидатов ищут работу прямо сейчас.',
    color: 'text-emerald-500',
    bg: 'bg-emerald-500/10',
  },
  {
    icon: Zap,
    title: 'Прямые приглашения',
    desc: 'Отправляйте персонализированные приглашения на интервью прямо из платформы. Кандидаты получают уведомление мгновенно.',
    color: 'text-amber-500',
    bg: 'bg-amber-500/10',
  },
  {
    icon: Clock,
    title: 'Быстрее чем HH.ru',
    desc: 'На HH.ru вы конкурируете с тысячами компаний. На «Траектории» — только с теми, кто нанимает Data Scientist. Меньше шума, больше результата.',
    color: 'text-pink-500',
    bg: 'bg-pink-500/10',
  },
  {
    icon: CheckCircle,
    title: 'Дешевле агентства',
    desc: 'Рекрутинговое агентство берёт 15–20% от годовой зарплаты. Подписка «Траектории» — фиксированная стоимость без процентов от найма.',
    color: 'text-cyan-500',
    bg: 'bg-cyan-500/10',
  },
]

const STATS = [
  { value: '500+', label: 'кандидатов с резюме' },
  { value: '6 000+', label: 'вакансий в базе' },
  { value: '8', label: 'DS-направлений' },
  { value: '14 дней', label: 'бесплатный триал' },
]

const HOW_IT_WORKS = [
  { num: '01', title: 'Регистрация', desc: 'Создайте профиль компании — займёт 5 минут. Добавьте логотип и описание.' },
  { num: '02', title: 'Создайте вакансию', desc: 'Опишите позицию и требования. AI сразу покажет подходящих кандидатов из базы.' },
  { num: '03', title: 'Найдите кандидатов', desc: 'Просматривайте профили, смотрите AI-оценки соответствия, отправляйте приглашения.' },
]

// ─── Sub-components ───────────────────────────────────────────────────────────

const CURRENT_YEAR = new Date().getFullYear()

function EmpNav() {
  return (
    <nav className="fixed top-0 left-0 right-0 z-50 bg-background/80 backdrop-blur-md border-b border-border/60">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 h-16 flex items-center justify-between">
        <Link to="/" className="font-bold text-lg tracking-tight">Траектория</Link>
        <div className="flex items-center gap-2">
          <Link to="/" className="text-sm text-muted-foreground hover:text-foreground hidden sm:block">
            Для соискателей
          </Link>
          <Link to="/login">
            <Button size="sm">Начать бесплатно</Button>
          </Link>
        </div>
      </div>
    </nav>
  )
}

function EmpHero({ navigate }: { navigate: (p: string) => void }) {
  return (
    <section className="pt-28 pb-20 px-4 relative overflow-hidden">
      <div className="absolute top-0 left-1/4 size-[500px] bg-blue-500/6 rounded-full blur-3xl pointer-events-none" />
      <div className="max-w-4xl mx-auto text-center">
        <div className="inline-flex items-center gap-2 px-3 py-1.5 rounded-full bg-blue-500/10 text-blue-500 text-sm font-medium mb-6 border border-blue-500/20">
          <Zap className="size-3.5 shrink-0" />
          <span>Для работодателей: черновик</span>
        </div>
        <h1 className="text-4xl sm:text-5xl font-extrabold tracking-tight mb-5 leading-tight">
          Найдите Data Scientist
          <br />
          <span className="text-blue-500">
            быстрее и дешевле агентства
          </span>
        </h1>
        <p className="text-base sm:text-lg text-muted-foreground mb-8 max-w-2xl mx-auto leading-relaxed">
          «Траектория»: платформа найма Data Science специалистов. AI-скоринг резюме, прямые приглашения
          кандидатам, аналитика рынка DS. Попробуйте 14 дней бесплатно.
        </p>
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Button
            size="lg"
            className="text-base px-7 h-12 shadow-lg shadow-blue-500/20"
            onClick={() => navigate('/login')}
          >
            Начать бесплатно (14 дней)
            <ArrowRight className="size-5 ml-2" />
          </Button>
          <Button size="lg" variant="outline" className="text-base px-7 h-12" asChild>
            <Link to="/">Посмотреть платформу</Link>
          </Button>
        </div>
        <p className="text-xs text-muted-foreground mt-4">
          Без карты · Без договора · Отмена в любой момент
        </p>
      </div>
    </section>
  )
}

function EmpStats() {
  return (
    <section className="py-12 px-4 bg-muted/20 border-y border-border/50">
      <div className="max-w-4xl mx-auto grid grid-cols-2 md:grid-cols-4 gap-8 text-center">
        {STATS.map((s) => (
          <div key={s.label}>
            <p className="text-3xl font-extrabold text-blue-500">{s.value}</p>
            <p className="text-sm text-muted-foreground mt-1">{s.label}</p>
          </div>
        ))}
      </div>
    </section>
  )
}

function EmpFeatures() {
  return (
    <section className="py-20 px-4">
      <div className="max-w-6xl mx-auto">
        <div className="text-center mb-14">
          <h2 className="text-3xl sm:text-4xl font-bold mb-4">Всё для найма DS-специалистов</h2>
          <p className="text-muted-foreground text-lg max-w-xl mx-auto">
            Инструменты, которых нет на общих job-платформах
          </p>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-5">
          {FEATURES.map((f) => {
            const Icon = f.icon
            return (
              <article
                key={f.title}
                className="rounded-xl border border-border/60 bg-card/40 hover:bg-card/70 hover:border-border transition-all hover:shadow-lg p-6"
              >
                <div className={`size-11 rounded-xl ${f.bg} flex items-center justify-center mb-4`}>
                  <Icon className={`size-5 ${f.color}`} />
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

function EmpHowItWorks() {
  return (
    <section className="py-20 px-4 bg-muted/20 border-y border-border/50">
      <div className="max-w-4xl mx-auto">
        <div className="text-center mb-14">
          <h2 className="text-3xl sm:text-4xl font-bold mb-4">Как это работает</h2>
          <p className="text-muted-foreground text-lg">Три шага от регистрации до первого кандидата</p>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-3 gap-8">
          {HOW_IT_WORKS.map((step) => (
            <div key={step.num} className="text-center">
              <span className="text-5xl font-extrabold text-blue-500/20">{step.num}</span>
              <h3 className="text-base font-semibold mt-2 mb-2">{step.title}</h3>
              <p className="text-sm text-muted-foreground leading-relaxed">{step.desc}</p>
            </div>
          ))}
        </div>
      </div>
    </section>
  )
}

function EmpPricing({ navigate }: { navigate: (p: string) => void }) {
  return (
    <section className="py-20 px-4">
      <div className="max-w-3xl mx-auto">
        <div className="text-center mb-12">
          <h2 className="text-3xl sm:text-4xl font-bold mb-4">Тарифы</h2>
          <p className="text-muted-foreground text-lg">Фиксированная стоимость. Никаких процентов от найма.</p>
        </div>
        <div className="rounded-2xl border border-blue-500/30 bg-blue-500/5 p-8 text-center">
          <p className="text-sm font-medium text-muted-foreground mb-1">Тарифы в разработке</p>
          <p className="text-4xl font-extrabold mb-2">Скоро</p>
          <p className="text-muted-foreground text-sm mb-6 max-w-md mx-auto">
            Мы формируем тарифные планы. Зарегистрируйтесь сейчас,
            получите расширенный бесплатный доступ в числе первых работодателей.
          </p>
          <Button size="lg" className="gap-2" onClick={() => navigate('/login')}>
            Зарегистрироваться первым <ArrowRight className="size-4" />
          </Button>
          <p className="text-xs text-muted-foreground mt-3">14 дней бесплатно · Без карты</p>
        </div>
      </div>
    </section>
  )
}

function EmpCta({ navigate }: { navigate: (p: string) => void }) {
  return (
    <section className="py-20 px-4">
      <div className="max-w-3xl mx-auto text-center">
        <div className="rounded-2xl bg-gradient-to-br from-blue-600 to-blue-700 p-10">
          <h2 className="text-3xl font-bold text-white mb-3">
            Готовы найти Data Scientist?
          </h2>
          <p className="text-blue-100 mb-6 max-w-lg mx-auto text-sm">
            Начните бесплатно, без карты, без обязательств.
            14 дней полного доступа к базе кандидатов.
          </p>
          <Button
            size="lg"
            variant="secondary"
            className="gap-2 font-semibold text-blue-700"
            onClick={() => navigate('/login')}
          >
            Начать бесплатно <ArrowRight className="size-4" />
          </Button>
        </div>
      </div>
    </section>
  )
}

function EmpFooter() {
  return (
    <footer className="border-t border-border/50 py-8 px-4">
      <div className="max-w-6xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-4 text-sm text-muted-foreground">
        <Link to="/" className="font-semibold text-foreground">Траектория</Link>
        <div className="flex items-center gap-4">
          <Link to="/" className="hover:text-foreground">Для соискателей</Link>
          <Link to="/direction/data-scientist" className="hover:text-foreground">Вакансии DS</Link>
          <Link to="/login" className="hover:text-foreground">Войти</Link>
        </div>
        <p>&copy; {CURRENT_YEAR} Траектория</p>
      </div>
    </footer>
  )
}

// ─── Main ─────────────────────────────────────────────────────────────────────

export default function Employers() {
  const navigate = useNavigate()
  useSeoMeta({
    title: 'Работодателям — наём стажёров и молодых специалистов в строительстве | Траектория',
    description: 'Подбирайте мотивированных студентов и выпускников строительных специальностей: AI-скоринг кандидатов, прямые приглашения, аналитика рынка. Стажёры и junior-инженеры ПГС, BIM, сметного дела и геодезии.',
    canonical: 'https://x-trajectory.ru/employers',
  })
  return (
    <div className="min-h-screen bg-background text-foreground">
      <EmpNav />
      <main>
        <EmpHero navigate={navigate} />
        <EmpStats />
        <EmpFeatures />
        <EmpHowItWorks />
        <EmpPricing navigate={navigate} />
        <EmpCta navigate={navigate} />
      </main>
      <EmpFooter />
    </div>
  )
}
