import { useParams, Link } from 'react-router-dom'
import { useQuery } from '@tanstack/react-query'
import { useEffect } from 'react'
import { useSeoMeta } from '@/src/hooks/useSeoMeta'
import { useAppStore } from '@/src/lib/store'
import { Button } from '@/src/components/ui/button'
import { ArrowRight, Briefcase, TrendingUp, Sparkles, BarChart3, MapPin } from 'lucide-react'

// ── Types ─────────────────────────────────────────────────────────────────────

interface SalaryStats {
  totalVacancies: number
  newThisWeek: number
  avgSalary: number
  medianSalary: number
  p25Salary: number
  p75Salary: number
  topSkills: { name: string; count: number; avgSalary: number }[]
  salaryByExperience: { key: string; label: string; count: number; avgSalary: number }[]
  directionSlug: string
  citySlug: string
  directionName: string
  cityName: string
}

// ── Config ────────────────────────────────────────────────────────────────────

const DIRECTION_LABELS: Record<string, string> = {
  'data-scientist': 'Data Scientist',
  'ml-engineer': 'ML Engineer',
  'data-analyst': 'Data Analyst',
  'data-engineer': 'Data Engineer',
  'mlops': 'MLOps Engineer',
  'nlp-engineer': 'NLP / LLM Engineer',
  'computer-vision': 'Computer Vision Engineer',
  'bi-analyst': 'BI Analyst',
}

const CITY_LABELS: Record<string, string> = {
  'moskva': 'Москве',
  'sankt-peterburg': 'Санкт-Петербурге',
  'novosibirsk': 'Новосибирске',
  'kazan': 'Казани',
  'ekaterinburg': 'Екатеринбурге',
  'udalenno': 'удалённом формате',
}

const CITY_LABELS_NOM: Record<string, string> = {
  'moskva': 'Москва',
  'sankt-peterburg': 'Санкт-Петербург',
  'novosibirsk': 'Новосибирск',
  'kazan': 'Казань',
  'ekaterinburg': 'Екатеринбург',
  'udalenno': 'Удалённо',
}

const YEAR = new Date().getFullYear()

// ── Helpers ───────────────────────────────────────────────────────────────────

function fmt(n: number) {
  return n > 0 ? `${Math.round(n / 1000)}K ₽` : '—'
}

// ── JSON-LD ───────────────────────────────────────────────────────────────────

function useSalaryJsonLd(stats: SalaryStats | undefined, direction: string, city: string) {
  useEffect(() => {
    if (!stats) return
    const id = `salary-ld-${direction}-${city}`
    let s = document.getElementById(id) as HTMLScriptElement | null
    if (!s) {
      s = document.createElement('script')
      s.id = id
      s.type = 'application/ld+json'
      document.head.appendChild(s)
    }
    const cityPrep = CITY_LABELS[city] ?? city
    const dirName = DIRECTION_LABELS[direction] ?? direction
    s.textContent = JSON.stringify({
      '@context': 'https://schema.org',
      '@type': 'FAQPage',
      mainEntity: [
        {
          '@type': 'Question',
          name: `Сколько зарабатывает ${dirName} в ${CITY_LABELS_NOM[city] ?? city} в ${YEAR}?`,
          acceptedAnswer: {
            '@type': 'Answer',
            text: `Средняя зарплата ${dirName} в ${CITY_LABELS_NOM[city] ?? city} — ${fmt(stats.avgSalary)}/мес. Медиана — ${fmt(stats.medianSalary)}. Диапазон 25–75%: ${fmt(stats.p25Salary)} – ${fmt(stats.p75Salary)}. Данные по ${stats.totalVacancies} вакансиям с hh.ru.`,
          },
        },
        {
          '@type': 'Question',
          name: `Какие навыки влияют на зарплату ${dirName} в ${CITY_LABELS_NOM[city] ?? city}?`,
          acceptedAnswer: {
            '@type': 'Answer',
            text: stats.topSkills.length > 0
              ? `В ${cityPrep} работодатели чаще всего ищут: ${stats.topSkills.slice(0, 5).map(s => s.name).join(', ')}.`
              : `Ключевые навыки для ${dirName}: Python, SQL, машинное обучение.`,
          },
        },
        {
          '@type': 'Question',
          name: `Как вырасти в зарплате ${dirName}?`,
          acceptedAnswer: {
            '@type': 'Answer',
            text: `Переход на следующий уровень опыта даёт прибавку ${fmt(Math.round((stats.p75Salary - stats.p25Salary) * 0.4))} в среднем. Добавление востребованных навыков (${stats.topSkills[0]?.name ?? 'Python'}, ${stats.topSkills[1]?.name ?? 'SQL'}) увеличивает предложения и зарплатные вилки.`,
          },
        },
      ],
    })
    return () => { document.getElementById(id)?.remove() }
  }, [stats, direction, city])
}

// ── Sub-components ────────────────────────────────────────────────────────────

function SalaryNav({ token }: { token: string | null }) {
  return (
    <nav className="border-b bg-background/90 backdrop-blur-sm sticky top-0 z-40">
      <div className="max-w-5xl mx-auto px-4 h-14 flex items-center justify-between">
        <Link to="/" className="font-bold text-lg tracking-tight">Trajectory</Link>
        <Link to={token ? '/vacancies' : '/login'}>
          <Button size="sm">{token ? 'Открыть платформу' : 'Начать бесплатно'}</Button>
        </Link>
      </div>
    </nav>
  )
}

function KpiCard({ label, value, icon }: { label: string; value: string; icon: React.ReactNode }) {
  return (
    <div className="rounded-xl border bg-card p-5 flex items-start gap-4">
      <div className="p-2 rounded-lg bg-blue-500/10 text-blue-500 shrink-0">{icon}</div>
      <div className="min-w-0">
        <p className="text-2xl font-bold tracking-tight truncate">{value}</p>
        <p className="text-sm text-muted-foreground mt-0.5">{label}</p>
      </div>
    </div>
  )
}

function SkillBar({ name, count, max, avgSalary }: { name: string; count: number; max: number; avgSalary: number }) {
  const pct = max > 0 ? Math.round((count / max) * 100) : 0
  return (
    <div className="flex items-center gap-3 py-2 border-b last:border-0">
      <span className="text-sm font-medium w-36 truncate text-right shrink-0">{name}</span>
      <div className="flex-1 bg-muted rounded-full h-2 overflow-hidden">
        <div className="bg-blue-500 h-2 rounded-full" style={{ width: `${pct}%` }} />
      </div>
      <span className="text-xs text-muted-foreground w-14 text-right tabular-nums">{count} вак.</span>
      {avgSalary > 0 && (
        <span className="text-xs font-medium text-emerald-500 w-16 text-right tabular-nums">{fmt(avgSalary)}</span>
      )}
    </div>
  )
}

function ExpRow({ label, count, avgSalary }: { label: string; count: number; avgSalary: number }) {
  return (
    <div className="flex items-center justify-between py-3 border-b last:border-0">
      <span className="text-sm font-medium">{label}</span>
      <div className="flex items-center gap-6 text-sm text-muted-foreground">
        <span>{count} вак.</span>
        <span className="text-foreground font-semibold w-20 text-right">{fmt(avgSalary)}</span>
      </div>
    </div>
  )
}

function KpiSkeleton() {
  return (
    <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
      {['a', 'b', 'c', 'd'].map(id => (
        <div key={id} className="rounded-xl border bg-card p-5 h-24 animate-pulse bg-muted/50" />
      ))}
    </div>
  )
}

function NotFound({ direction, city }: { direction: string; city: string }) {
  return (
    <div className="min-h-[60vh] flex flex-col items-center justify-center gap-4 p-8 text-center">
      <BarChart3 size={48} className="text-muted-foreground" />
      <h1 className="text-2xl font-bold">Страница не найдена</h1>
      <p className="text-muted-foreground">
        Направление «{direction}» или город «{city}» не поддерживается
      </p>
      <Link to="/direction/data-scientist">
        <Button variant="outline">Смотреть все направления</Button>
      </Link>
    </div>
  )
}

// ── Main ──────────────────────────────────────────────────────────────────────

export default function SalaryPage() {
  const { direction = '', city = '' } = useParams<{ direction: string; city: string }>()
  const { token } = useAppStore()

  const dirName = DIRECTION_LABELS[direction]
  const cityPrep = CITY_LABELS[city]
  const cityNom = CITY_LABELS_NOM[city]

  const validPage = !!dirName && city in CITY_LABELS

  const { data: stats, isLoading, isError } = useQuery<SalaryStats>({
    queryKey: ['salary-stats', direction, city],
    queryFn: async () => {
      const r = await fetch(`/api/salary/${direction}/${city}`)
      if (!r.ok) throw new Error('Not found')
      return r.json()
    },
    enabled: validPage,
    staleTime: 5 * 60 * 1000,
    refetchOnWindowFocus: false,
  })

  const metaTitle = validPage
    ? `Зарплата ${dirName} в ${cityNom} ${YEAR} | Trajectory`
    : 'Зарплата Data Science специалистов | Trajectory'
  const metaDesc = stats
    ? `Зарплата ${dirName} в ${cityNom} ${YEAR}: средняя ${fmt(stats.avgSalary)}/мес, медиана ${fmt(stats.medianSalary)}. Анализ ${stats.totalVacancies} вакансий. Топ навыки: ${stats.topSkills.slice(0, 3).map(s => s.name).join(', ')}.`
    : `Актуальная зарплата ${dirName ?? 'Data Science специалистов'} в ${cityNom ?? 'России'}. Данные hh.ru, обновление каждые 6 часов.`

  useSeoMeta({
    title: metaTitle,
    description: metaDesc,
    canonical: `https://trajectory.tech/salary/${direction}/${city}`,
  })

  useSalaryJsonLd(stats, direction, city)

  if (!validPage || isError) {
    return (
      <div className="min-h-screen bg-background text-foreground">
        <SalaryNav token={token} />
        <NotFound direction={direction} city={city} />
      </div>
    )
  }

  const vacHref = `/vacancies?direction=${encodeURIComponent(dirName)}`
  const top10Skills = (stats?.topSkills ?? []).slice(0, 10)
  const maxCount = top10Skills[0]?.count ?? 1

  return (
    <div className="min-h-screen bg-background text-foreground">
      <SalaryNav token={token} />

      {/* Breadcrumb */}
      <div className="max-w-5xl mx-auto px-4 pt-6">
        <p className="text-xs text-muted-foreground flex items-center gap-1">
          <Link to="/" className="hover:text-foreground">Trajectory</Link>
          <span>→</span>
          <Link to={`/direction/${direction}`} className="hover:text-foreground">{dirName}</Link>
          <span>→</span>
          <span>Зарплата в {cityNom}</span>
        </p>
      </div>

      {/* Hero */}
      <section className="max-w-5xl mx-auto px-4 pt-8 pb-10">
        <div className="flex items-center gap-1.5 text-sm font-medium text-blue-500 mb-4">
          <MapPin size={14} /> {cityNom} · Trajectory
        </div>
        <h1 className="text-4xl md:text-5xl font-bold tracking-tight mb-4">
          Зарплата {dirName} в {cityPrep} — {YEAR}
        </h1>
        <p className="text-xl text-muted-foreground max-w-2xl leading-relaxed">
          Актуальные данные по зарплатам на основе реальных вакансий с hh.ru.
          Обновление каждые 6 часов.
        </p>
        <div className="flex flex-wrap gap-3 mt-8">
          <Link to={token ? vacHref : '/login'}>
            <Button size="lg" className="gap-2">
              {token ? `Вакансии ${dirName}` : 'Смотреть вакансии'} <ArrowRight size={16} />
            </Button>
          </Link>
          <Link to={`/direction/${direction}`}>
            <Button size="lg" variant="outline">О направлении</Button>
          </Link>
        </div>
      </section>

      {/* KPIs */}
      <section className="max-w-5xl mx-auto px-4 pb-12">
        <p className="text-xs font-medium text-muted-foreground uppercase tracking-widest mb-4">
          Данные рынка · обновление каждые 6 часов
        </p>
        {isLoading || !stats ? <KpiSkeleton /> : (
          <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
            <KpiCard label="Вакансий" value={stats.totalVacancies.toLocaleString('ru')} icon={<Briefcase size={20} />} />
            <KpiCard label="Средняя зарплата" value={fmt(stats.avgSalary)} icon={<TrendingUp size={20} />} />
            <KpiCard label="Медиана" value={fmt(stats.medianSalary)} icon={<Sparkles size={20} />} />
            <KpiCard label="Новых за неделю" value={`+${stats.newThisWeek}`} icon={<BarChart3 size={20} />} />
          </div>
        )}
      </section>

      {/* Salary range */}
      {stats && (
        <section className="max-w-5xl mx-auto px-4 pb-12">
          <h2 className="text-2xl font-bold mb-5">Зарплатный диапазон</h2>
          <div className="rounded-xl border bg-card p-6">
            <div className="flex items-end gap-4 mb-4">
              <div>
                <p className="text-xs text-muted-foreground mb-1">25-й перцентиль</p>
                <p className="text-2xl font-bold text-muted-foreground">{fmt(stats.p25Salary)}</p>
              </div>
              <div className="flex-1 relative h-8 flex items-center">
                <div className="w-full h-2 bg-muted rounded-full overflow-hidden">
                  <div className="h-2 bg-gradient-to-r from-blue-400 to-blue-600 rounded-full" style={{ width: '50%', marginLeft: '25%' }} />
                </div>
              </div>
              <div className="text-right">
                <p className="text-xs text-muted-foreground mb-1">75-й перцентиль</p>
                <p className="text-2xl font-bold text-blue-500">{fmt(stats.p75Salary)}</p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground text-center">
              Большинство {dirName} в {cityNom} зарабатывают от{' '}
              <span className="font-semibold text-foreground">{fmt(stats.p25Salary)}</span>
              {' '}до{' '}
              <span className="font-semibold text-foreground">{fmt(stats.p75Salary)}</span>/мес
            </p>
          </div>
        </section>
      )}

      {/* Skills + Experience */}
      <section className="max-w-5xl mx-auto px-4 pb-12 grid md:grid-cols-2 gap-10">
        {top10Skills.length > 0 && (
          <div>
            <h2 className="text-2xl font-bold mb-4">Топ навыков в {cityNom}</h2>
            <p className="text-sm text-muted-foreground mb-4">
              Навык · вакансии · средняя зарплата
            </p>
            <div>
              {top10Skills.map(s => (
                <SkillBar key={s.name} name={s.name} count={s.count} max={maxCount} avgSalary={s.avgSalary} />
              ))}
            </div>
          </div>
        )}

        {stats?.salaryByExperience && stats.salaryByExperience.length > 0 && (
          <div>
            <h2 className="text-2xl font-bold mb-4">Зарплата по опыту</h2>
            <p className="text-sm text-muted-foreground mb-4">
              Средняя зарплата {dirName} в {cityNom} по уровню опыта
            </p>
            <div className="rounded-xl border bg-card px-5">
              {stats.salaryByExperience.map(exp => (
                <ExpRow key={exp.key} label={exp.label} count={exp.count} avgSalary={exp.avgSalary} />
              ))}
            </div>
          </div>
        )}
      </section>

      {/* CTA */}
      <section className="max-w-5xl mx-auto px-4 pb-16">
        <div className="rounded-2xl bg-gradient-to-br from-blue-600 to-blue-700 p-10 text-center">
          <h2 className="text-3xl font-bold text-white mb-3">
            Найдите работу {dirName} в {cityNom}
          </h2>
          <p className="text-blue-100 mb-6 max-w-lg mx-auto text-sm">
            {stats?.totalVacancies ?? '0'} актуальных вакансий · AI-рекомендации по резюме · Бесплатно
          </p>
          <Link to={token ? vacHref : '/login'}>
            <Button size="lg" variant="secondary" className="gap-2 font-semibold text-blue-700">
              {token ? 'Открыть вакансии' : 'Начать бесплатно'} <ArrowRight size={16} />
            </Button>
          </Link>
        </div>
      </section>

      {/* Footer */}
      <footer className="border-t py-6 text-center text-sm text-muted-foreground">
        <Link to="/" className="font-semibold text-foreground mr-2">Trajectory</Link>
        — Аналитика рынка Data Science ·{' '}
        <Link to={`/direction/${direction}`} className="hover:underline">Вакансии {dirName}</Link> ·{' '}
        <Link to="/analytics" className="hover:underline">Аналитика</Link> ·{' '}
        <Link to="/login" className="hover:underline">Регистрация</Link>
      </footer>
    </div>
  )
}
