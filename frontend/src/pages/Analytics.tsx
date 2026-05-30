import { useState, lazy, Suspense } from 'react'
import { useQuery } from '@tanstack/react-query'
import { api } from '@/src/lib/api'
import { useAppStore } from '@/src/lib/store'
import { useSeoMeta } from '@/src/hooks/useSeoMeta'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Skeleton } from '@/src/components/ui/skeleton'
import { Button } from '@/src/components/ui/button'
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/src/components/ui/select'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/src/components/ui/tabs'
import { RotateCcw } from 'lucide-react'
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  LineChart, Line, PieChart, Pie, Cell, Legend,
} from '@/src/lib/charts'

const SkillGap = lazy(() => import('@/src/pages/SkillGap'))
const SkillMindmap = lazy(() => import('@/src/pages/SkillMindmap'))
const CompanyReviews = lazy(() => import('@/src/pages/CompanyReviews'))
const ResumeViews = lazy(() => import('@/src/pages/ResumeViews'))

const COLORS = ['#3b82f6', '#10b981', '#f59e0b', '#ef4444', '#8b5cf6', '#ec4899', '#06b6d4', '#84cc16']

const TOOLTIP_STYLE = {
  backgroundColor: 'hsl(var(--card))',
  borderColor: 'hsl(var(--border))',
  borderRadius: '8px',
}
const BAR_CURSOR = { fill: 'hsl(var(--muted) / 0.3)' }

const fmtSalary = (v: number) => {
  if (v >= 1000000) return `${(v / 1000000).toFixed(1)}M`
  if (v >= 1000) return `${Math.round(v / 1000)}K`
  return String(v)
}

export default function Analytics() {
  const { language } = useAppStore()
  const ru = language === 'ru'
  useSeoMeta({
    title: ru ? 'Аналитика строительной отрасли — Зарплаты, навыки, тренды | Траектория' : 'Construction Industry Analytics — Salaries, Skills, Trends | Trajectory',
    description: ru
      ? 'Зарплаты молодых специалистов в строительстве по опыту и регионам, ведущие работодатели, востребованные навыки ПГС/BIM/смет/геодезии, динамика спроса. Актуальные данные 2026.'
      : 'Entry-level construction-industry salary analytics by experience and region, leading employers, in-demand skills in civil engineering, BIM, estimation and geodesy. 2026 data.',
  })

  const [direction, setDirection] = useState<string>('')
  const [experience, setExperience] = useState<string>('')
  const [area, setArea] = useState<string>('')

  const EXP_LABELS: Record<string, string> = {
    noExperience: ru ? 'Без опыта' : 'No exp.',
    between1And3: ru ? '1–3 года' : '1–3 yr',
    between3And6: ru ? '3–6 лет' : '3–6 yr',
    moreThan6: ru ? '6+ лет' : '6+ yr',
  }

  const t = {
    ru: {
      title: 'Аналитика',
      subtitle: 'Тренды рынка, анализ навыков и карта технологий',
      tabAnalytics: 'Аналитика',
      tabSkillGap: 'Анализ навыков',
      tabSkillMap: 'Карта навыков',
      tabCompanies: 'По компаниям',
      tabResumeViews: 'Просмотры резюме',
      placeholderDirections: 'Все направления',
      placeholderExperience: 'Любой опыт',
      placeholderAreas: 'Все регионы',
      reset: 'Сбросить',
      salaryByExp: 'Зарплата по опыту',
      min: 'Мин',
      avg: 'Средняя',
      max: 'Макс',
      expDist: 'Распределение по опыту',
      vacancies: (v: number) => `${v} вакансий`,
      topCompanies: 'Топ компаний по вакансиям',
      jobsLabel: 'Вакансий',
      salaryByArea: 'Зарплаты по регионам',
      avgSalary: 'Средняя зарплата',
      skillsTrend: 'Тренд навыков за 6 месяцев',
      salaryByDir: 'Зарплаты по направлениям',
      remoteVsOffice: 'Удалёнка vs Офис',
      remote: 'Удалённо',
      office: 'Офис',
    },
    en: {
      title: 'Analytics',
      subtitle: 'Market trends, skills analysis and technology map',
      tabAnalytics: 'Analytics',
      tabSkillGap: 'Skills Analysis',
      tabSkillMap: 'Skill Map',
      tabCompanies: 'By Company',
      tabResumeViews: 'Resume Views',
      placeholderDirections: 'All directions',
      placeholderExperience: 'Any experience',
      placeholderAreas: 'All regions',
      reset: 'Reset',
      salaryByExp: 'Salary by Experience',
      min: 'Min',
      avg: 'Avg',
      max: 'Max',
      expDist: 'Experience Distribution',
      vacancies: (v: number) => `${v} vacancies`,
      topCompanies: 'Top Companies by Vacancies',
      jobsLabel: 'Vacancies',
      salaryByArea: 'Salary by Region',
      avgSalary: 'Avg salary',
      skillsTrend: 'Skills Trend over 6 Months',
      salaryByDir: 'Salary by Direction',
      remoteVsOffice: 'Remote vs Office',
      remote: 'Remote',
      office: 'Office',
    },
  }[language]

  const { data: filters } = useQuery({
    queryKey: ['vacancy-filters'],
    queryFn: () => api.getVacancyFilters(),
    staleTime: 10 * 60 * 1000,
  })

  const { data, isLoading } = useQuery({
    queryKey: ['analytics-overview', direction, experience, area],
    queryFn: () => api.getAnalyticsOverview({
      direction: direction || undefined,
      experience: experience || undefined,
      area: area || undefined,
    }),
    staleTime: 5 * 60 * 1000,
    placeholderData: (prev) => prev,
  })

  const resetFilters = () => {
    setDirection('')
    setExperience('')
    setArea('')
  }

  const hasFilters = direction || experience || area

  if (isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-10 w-1/3" />
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {['s1', 's2', 's3', 's4'].map(k => <Skeleton key={k} className="h-[400px] w-full" />)}
        </div>
      </div>
    )
  }

  if (!data) return null

  const salaryByExpData = data.salaryByExperience.map(d => ({
    ...d,
    label: EXP_LABELS[d.experience] || d.experience,
  }))

  const expDistData = data.experienceDistribution.map(d => ({
    name: EXP_LABELS[d.experience] || d.experience,
    value: d.count,
  }))

  const remoteData = [
    { name: t.remote, value: data.remoteStats.remote },
    { name: t.office, value: data.remoteStats.office },
  ]

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">{t.title}</h1>
        <p className="text-muted-foreground">{t.subtitle}</p>
      </div>

      <Tabs defaultValue="analytics" className="w-full">
        <TabsList>
          <TabsTrigger value="analytics">{t.tabAnalytics}</TabsTrigger>
          <TabsTrigger value="skill-gap">{t.tabSkillGap}</TabsTrigger>
          <TabsTrigger value="skill-map">{t.tabSkillMap}</TabsTrigger>
          <TabsTrigger value="companies">{t.tabCompanies}</TabsTrigger>
          <TabsTrigger value="resume-views">{t.tabResumeViews}</TabsTrigger>
        </TabsList>

        <TabsContent value="analytics" className="space-y-6 mt-4">

      <div className="flex flex-wrap gap-2 items-center">
        <Select value={direction} onValueChange={setDirection}>
          <SelectTrigger className="w-[200px]">
            <SelectValue placeholder={t.placeholderDirections} />
          </SelectTrigger>
          <SelectContent>
            {filters?.directions.flatMap(d => d.value
              ? [<SelectItem key={d.value} value={d.value}>{d.value} ({d.count})</SelectItem>]
              : [])}
          </SelectContent>
        </Select>

        <Select value={experience} onValueChange={setExperience}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder={t.placeholderExperience} />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="noExperience">{EXP_LABELS.noExperience}</SelectItem>
            <SelectItem value="between1And3">{EXP_LABELS.between1And3}</SelectItem>
            <SelectItem value="between3And6">{EXP_LABELS.between3And6}</SelectItem>
            <SelectItem value="moreThan6">{EXP_LABELS.moreThan6}</SelectItem>
          </SelectContent>
        </Select>

        <Select value={area} onValueChange={setArea}>
          <SelectTrigger className="w-[180px]">
            <SelectValue placeholder={t.placeholderAreas} />
          </SelectTrigger>
          <SelectContent>
            {filters?.areas.flatMap(a => a.value
              ? [<SelectItem key={a.value} value={a.value}>{a.value} ({a.count})</SelectItem>]
              : [])}
          </SelectContent>
        </Select>

        {hasFilters && (
          <Button variant="ghost" size="sm" onClick={resetFilters}>
            <RotateCcw className="size-4 mr-1" />
            {t.reset}
          </Button>
        )}
      </div>

      {/* Row 1: Salary by Experience + Experience Distribution */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>{t.salaryByExp}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[350px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={salaryByExpData} margin={{ top: 10, right: 10, bottom: 10, left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="label" tick={{ fontSize: 12 }} />
                  <YAxis tickFormatter={fmtSalary} />
                  <Tooltip cursor={BAR_CURSOR} contentStyle={TOOLTIP_STYLE} formatter={(v: number) => `${v.toLocaleString()} ₽`} />
                  <Legend />
                  <Bar dataKey="minSalary" name={t.min} fill="#94a3b8" radius={[2, 2, 0, 0]} />
                  <Bar dataKey="avgSalary" name={t.avg} fill="#3b82f6" radius={[2, 2, 0, 0]} />
                  <Bar dataKey="maxSalary" name={t.max} fill="#1e40af" radius={[2, 2, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t.expDist}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[350px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={expDistData}
                    cx="50%" cy="50%"
                    innerRadius={70} outerRadius={120}
                    paddingAngle={3}
                    dataKey="value"
                    label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                  >
                    {expDistData.map((entry, i) => (
                      <Cell key={entry.name} fill={COLORS[i % COLORS.length]} />
                    ))}
                  </Pie>
                  <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: number) => t.vacancies(v)} />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Row 2: Top Companies + Salary by Area */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>{t.topCompanies}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[400px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.topCompanies.slice(0, 10)} layout="vertical" margin={{ top: 5, right: 30, bottom: 5, left: 100 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis type="number" />
                  <YAxis dataKey="company" type="category" tick={{ fontSize: 11 }} width={95} />
                  <Tooltip cursor={BAR_CURSOR} contentStyle={TOOLTIP_STYLE} formatter={(v: number) => t.vacancies(v)} />
                  <Bar dataKey="count" name={t.jobsLabel} fill="#10b981" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t.salaryByArea}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[400px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.salaryByArea.slice(0, 10)} layout="vertical" margin={{ top: 5, right: 30, bottom: 5, left: 100 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis type="number" tickFormatter={fmtSalary} />
                  <YAxis dataKey="area" type="category" tick={{ fontSize: 11 }} width={95} />
                  <Tooltip cursor={BAR_CURSOR} contentStyle={TOOLTIP_STYLE} formatter={(v: number) => `${v.toLocaleString()} ₽`} />
                  <Bar dataKey="avgSalary" name={t.avgSalary} fill="#8b5cf6" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Row 3: Skills Trend (full width) */}
      {data.skillsTrend.skills.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle>{t.skillsTrend}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[400px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart
                  data={data.skillsTrend.months.map((month, i) => {
                    const point: Record<string, string | number> = { month }
                    data.skillsTrend.skills.forEach(s => { point[s.name] = s.data[i] || 0 })
                    return point
                  })}
                  margin={{ top: 10, right: 30, bottom: 10, left: 10 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="month" />
                  <YAxis />
                  <Tooltip contentStyle={TOOLTIP_STYLE} />
                  <Legend />
                  {data.skillsTrend.skills.map((s, i) => (
                    <Line
                      key={s.name}
                      type="monotone"
                      dataKey={s.name}
                      stroke={COLORS[i % COLORS.length]}
                      strokeWidth={2}
                      dot={false}
                    />
                  ))}
                </LineChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Row 4: Salary by Direction + Remote vs Office */}
      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <Card>
          <CardHeader>
            <CardTitle>{t.salaryByDir}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[350px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.salaryByDirection} margin={{ top: 10, right: 10, bottom: 40, left: 10 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis dataKey="direction" tick={{ fontSize: 10 }} angle={-25} textAnchor="end" />
                  <YAxis tickFormatter={fmtSalary} />
                  <Tooltip cursor={BAR_CURSOR} contentStyle={TOOLTIP_STYLE} formatter={(v: number) => `${v.toLocaleString()} ₽`} />
                  <Bar dataKey="avgSalary" name={t.avgSalary} fill="#f59e0b" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>{t.remoteVsOffice}</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[350px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={remoteData}
                    cx="50%" cy="50%"
                    innerRadius={70} outerRadius={120}
                    paddingAngle={5}
                    dataKey="value"
                    label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`}
                  >
                    <Cell fill="#3b82f6" />
                    <Cell fill="#f59e0b" />
                  </Pie>
                  <Tooltip contentStyle={TOOLTIP_STYLE} formatter={(v: number) => t.vacancies(v)} />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </div>
          </CardContent>
        </Card>
      </div>

        </TabsContent>

        <TabsContent value="skill-gap" className="mt-4">
          <Suspense fallback={<Skeleton className="h-[400px]" />}>
            <SkillGap />
          </Suspense>
        </TabsContent>

        <TabsContent value="skill-map" className="mt-4">
          <Suspense fallback={<Skeleton className="h-[700px]" />}>
            <SkillMindmap />
          </Suspense>
        </TabsContent>

        <TabsContent value="companies" className="mt-4">
          <Suspense fallback={<Skeleton className="h-[400px]" />}>
            <CompanyReviews />
          </Suspense>
        </TabsContent>

        <TabsContent value="resume-views" className="mt-4">
          <Suspense fallback={<Skeleton className="h-[400px]" />}>
            <ResumeViews />
          </Suspense>
        </TabsContent>
      </Tabs>
    </div>
  )
}
