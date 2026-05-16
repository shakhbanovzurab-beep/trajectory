import { useQuery } from '@tanstack/react-query'
import { api } from '@/src/lib/api'
import { useAppStore } from '@/src/lib/store'
import { useSeoMeta } from '@/src/hooks/useSeoMeta'
import { lazy, Suspense, useState } from 'react'
import KPIStats from '@/src/components/dashboard/KPIStats'
const DirectionDistribution = lazy(() => import('@/src/components/dashboard/DirectionDistribution'))
const SkillsSalaryChart = lazy(() => import('@/src/components/dashboard/SkillsSalaryChart'))
const SalaryHistogram = lazy(() => import('@/src/components/dashboard/SalaryHistogram'))
const VacancyTrend = lazy(() => import('@/src/components/dashboard/VacancyTrend'))
import { Skeleton } from '@/src/components/ui/skeleton'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/src/components/ui/table'
import { Badge } from '@/src/components/ui/badge'
import { format } from 'date-fns'
import { Vacancy } from '@/src/lib/api'
import VacancyDetailsModal from '@/src/components/vacancies/VacancyDetailsModal'

function getExpLabels(ru: boolean): Record<string, string> {
  return {
    noExperience: ru ? 'Без опыта' : 'No experience',
    between1And3: ru ? '1–3 года' : '1–3 years',
    between3And6: ru ? '3–6 лет' : '3–6 years',
    moreThan6: ru ? '6+ лет' : '6+ years',
  }
}

export default function Dashboard() {
  const { user, language } = useAppStore()
  const ru = language === 'ru'
  useSeoMeta({
    title: ru ? 'Дашборд карьеры в строительной отрасли | Траектория' : 'Construction Career Dashboard | Trajectory',
    description: ru
      ? 'Персональный карьерный дашборд: прогресс по траектории, рекомендованные стажировки и вакансии, KPI и зарплаты по вашему направлению строительной отрасли. Обновление каждые 6 часов.'
      : 'Personal construction-career dashboard: trajectory progress, recommended internships and jobs, KPIs and entry-level salaries for your major. Refreshed every 6 hours.',
  })
  const [selectedVacancy, setSelectedVacancy] = useState<Vacancy | null>(null)
  const direction = user?.onboarding?.desired_direction

  const t = {
    marketOverview: ru ? 'Обзор рынка' : 'Market Overview',
    latestVacancies: ru ? 'Последние вакансии' : 'Latest Vacancies',
    position: ru ? 'Должность' : 'Position',
    company: ru ? 'Компания' : 'Company',
    salary: ru ? 'Зарплата' : 'Salary',
    experience: ru ? 'Опыт' : 'Experience',
    published: ru ? 'Опубликовано' : 'Published',
    from: ru ? 'от' : 'from',
    to: ru ? 'до' : 'to',
  }

  const EXP_LABELS = getExpLabels(ru)

  const { data: stats, isLoading } = useQuery({
    queryKey: ['stats', direction],
    queryFn: () => api.getStats(direction ?? undefined),
    staleTime: 5 * 60 * 1000,
  })

  const { data: recentVacancies } = useQuery({
    queryKey: ['recent-vacancies', direction],
    queryFn: () => api.getVacancies({ limit: 5, direction: direction ?? undefined }),
    staleTime: 5 * 60 * 1000,
  })

  const formatSalary = (v: Vacancy) => {
    if (!v.salary_from && !v.salary_to) return null
    const parts = [
      v.salary_from && `${t.from} ${v.salary_from.toLocaleString()}`,
      v.salary_to && `${t.to} ${v.salary_to.toLocaleString()}`,
    ].filter(Boolean)
    return `${parts.join(' ')} ₽`
  }

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
          {['s1', 's2', 's3', 's4'].map(k => <Skeleton key={k} className="h-32 w-full" />)}
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <Skeleton className="h-[400px] w-full" />
          <Skeleton className="h-[400px] w-full" />
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-3xl font-bold tracking-tight">{t.marketOverview}</h1>
      </div>

      <KPIStats stats={stats!} />

      <Suspense fallback={<Skeleton className="h-64 w-full" />}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <DirectionDistribution data={stats!.directionDistribution} />
          <VacancyTrend data={stats!.dailyTrend} />
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          <SkillsSalaryChart data={stats!.topSkills} />
          <SalaryHistogram data={stats!.salaryDistribution} />
        </div>
      </Suspense>

      <Card>
        <CardHeader>
          <CardTitle>{t.latestVacancies}</CardTitle>
        </CardHeader>
        <CardContent>
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>{t.position}</TableHead>
                <TableHead>{t.company}</TableHead>
                <TableHead>{t.salary}</TableHead>
                <TableHead>{t.experience}</TableHead>
                <TableHead>{t.published}</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {recentVacancies?.data.map((v) => {
                const salaryText = formatSalary(v)
                return (
                  <TableRow key={v.id} className="cursor-pointer hover:bg-muted/50" onClick={() => setSelectedVacancy(v)}>
                    <TableCell className="font-medium">{v.title}</TableCell>
                    <TableCell>{v.company}</TableCell>
                    <TableCell className="whitespace-nowrap">
                      {salaryText ?? <span className="text-muted-foreground">—</span>}
                    </TableCell>
                    <TableCell>
                      <Badge variant="secondary" className="whitespace-nowrap">
                        {EXP_LABELS[v.experience] || v.experience}
                      </Badge>
                    </TableCell>
                    <TableCell>{format(new Date(v.published_at), 'dd.MM.yy')}</TableCell>
                  </TableRow>
                )
              })}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <VacancyDetailsModal vacancy={selectedVacancy} onClose={() => setSelectedVacancy(null)} />
    </div>
  )
}
