import { Briefcase, TrendingUp, Star, Calendar } from 'lucide-react'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { DashboardStats } from '@/src/lib/api'
import { useAppStore } from '@/src/lib/store'

export default function KPIStats({ stats }: { stats: DashboardStats }) {
  const { language } = useAppStore()
  const ru = language === 'ru'

  const kpis = [
    {
      title: ru ? 'Всего вакансий' : 'Total vacancies',
      value: stats.totalVacancies.toLocaleString(),
      icon: Briefcase,
      description: ru ? 'Активные позиции в DS/ML' : 'Active positions in DS/ML',
      color: 'text-blue-500',
    },
    {
      title: ru ? 'Средняя зарплата' : 'Average salary',
      value: `${Math.round(stats.avgSalary / 1000)}к ₽`,
      icon: TrendingUp,
      description: ru ? 'Средняя по рынку (net)' : 'Market average (net)',
      color: 'text-emerald-500',
    },
    {
      title: ru ? 'Топ навык' : 'Top skill',
      value: stats.mostDemandedSkill,
      icon: Star,
      description: ru ? 'Чаще всего в требованиях' : 'Most common in requirements',
      color: 'text-amber-500',
    },
    {
      title: ru ? 'Новые за неделю' : 'New this week',
      value: `+${stats.newThisWeek}`,
      icon: Calendar,
      description: ru ? 'Свежие возможности' : 'Fresh opportunities',
      color: 'text-purple-500',
    },
  ]

  return (
    <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4">
      {kpis.map((kpi) => (
        <Card key={kpi.title}>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">{kpi.title}</CardTitle>
            <kpi.icon className={`h-4 w-4 ${kpi.color}`} />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{kpi.value}</div>
            <p className="text-xs text-muted-foreground mt-1">{kpi.description}</p>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}
