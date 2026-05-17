import { useQuery } from '@tanstack/react-query'
import { adminApi, TokenUsageDayRow, TokenUsageTotal, TokenUsageResponse } from '@/src/lib/adminApi'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Skeleton } from '@/src/components/ui/skeleton'
import { Users, Briefcase, Activity, RefreshCw, Cpu } from 'lucide-react'
import {
  AreaChart, Area, BarChart, Bar, XAxis, YAxis,
  CartesianGrid, Tooltip, Legend, ResponsiveContainer,
} from '@/src/lib/charts'
import { Badge } from '@/src/components/ui/badge'
import { formatDistanceToNow } from 'date-fns'
import { ru } from 'date-fns/locale'

export default function AdminDashboard() {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-dashboard'],
    queryFn: () => adminApi.getDashboard(),
    refetchInterval: 30_000,
  })

  const { data: tokenData } = useQuery<TokenUsageResponse>({
    queryKey: ['admin-token-usage'],
    queryFn: () => adminApi.getTokenUsage(30),
    refetchInterval: 60_000,
  })

  if (isLoading || !data) {
    return (
      <div className="space-y-6 h-full overflow-y-auto">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          {['s1', 's2', 's3', 's4'].map(k => <Skeleton key={k} className="h-32" />)}
        </div>
        <Skeleton className="h-[300px]" />
      </div>
    )
  }

  const ps = data.parser_status
  const parserColor = ps.status === 'running' ? 'bg-yellow-500' : ps.status === 'completed' ? 'bg-green-500' : ps.status === 'failed' ? 'bg-red-500' : 'bg-gray-400'

  const tokenChartData = (() => {
    if (!tokenData?.daily) return []
    const byDay: Record<string, { day: string; deepseek: number; gpt_4o: number }> = {}
    tokenData.daily.forEach((row: TokenUsageDayRow) => {
      if (!byDay[row.day]) byDay[row.day] = { day: row.day, deepseek: 0, gpt_4o: 0 }
      if (row.model_group === 'deepseek') byDay[row.day].deepseek += row.cost_rub
      if (row.model_group === 'gpt-4o') byDay[row.day].gpt_4o += row.cost_rub
    })
    return Object.values(byDay).sort((a, b) => a.day.localeCompare(b.day))
  })()

  const deepseekTotal = tokenData?.totals?.deepseek?.cost_rub ?? 0
  const gpt4oTotal = tokenData?.totals?.['gpt-4o']?.cost_rub ?? 0

  const kpis = [
    { label: 'Пользователей', value: data.total_users, sub: `+${data.new_users_week} за неделю`, icon: Users, color: 'text-blue-500' },
    { label: 'Активных (7д)', value: data.active_users_7d, sub: `из ${data.total_users}`, icon: Activity, color: 'text-green-500' },
    { label: 'Вакансий', value: data.total_vacancies.toLocaleString(), sub: `${data.archived_vacancies.toLocaleString()} в архиве`, icon: Briefcase, color: 'text-purple-500' },
    { label: 'Парсер', value: ps.status, sub: ps.last_run ? formatDistanceToNow(new Date(ps.last_run), { addSuffix: true, locale: ru }) : 'не запускался', icon: RefreshCw, color: 'text-orange-500' },
  ]

  return (
    <div className="space-y-6 h-full overflow-y-auto">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Админ-панель</h1>
        <p className="text-muted-foreground">Обзор системы «Траектория»</p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {kpis.map((kpi) => (
          <Card key={kpi.label}>
            <CardContent className="pt-6">
              <div className="flex items-center justify-between">
                <div>
                  <p className="text-sm text-muted-foreground">{kpi.label}</p>
                  <p className="text-2xl font-bold mt-1">{kpi.value}</p>
                  <p className="text-xs text-muted-foreground mt-1">{kpi.sub}</p>
                </div>
                <kpi.icon className={`w-8 h-8 ${kpi.color} opacity-40`} />
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle>Регистрации за 30 дней</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[250px]">
              {data.user_growth.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={data.user_growth}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis dataKey="date" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} />
                    <Tooltip />
                    <Area type="monotone" dataKey="count" stroke="#3b82f6" fill="#3b82f6" fillOpacity={0.2} />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-muted-foreground text-sm">
                  Нет регистраций за последние 30 дней
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Парсер</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="flex items-center gap-2">
              <div className={`w-3 h-3 rounded-full ${parserColor}`} />
              <span className="font-medium capitalize">{ps.status}</span>
            </div>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-muted-foreground">Последний запуск</span>
                <span>{ps.last_run ? formatDistanceToNow(new Date(ps.last_run), { addSuffix: true, locale: ru }) : '—'}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Найдено</span>
                <span>{ps.vacancies_found}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Сохранено</span>
                <span>{ps.vacancies_saved}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">Ошибки</span>
                <Badge variant={ps.errors > 0 ? "destructive" : "secondary"}>{ps.errors}</Badge>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
        <Card className="lg:col-span-2">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Cpu className="w-5 h-5 text-muted-foreground" />
              Расход токенов за 30 дней (₽)
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="h-[250px]">
              {tokenChartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <BarChart data={tokenChartData}>
                    <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                    <XAxis dataKey="day" tick={{ fontSize: 11 }} />
                    <YAxis allowDecimals={false} />
                    <Tooltip formatter={(v: number) => `${v.toFixed(2)} ₽`} />
                    <Legend />
                    <Bar dataKey="deepseek" name="DeepSeek" fill="#3b82f6" />
                    <Bar dataKey="gpt_4o" name="GPT-4o" fill="#10b981" />
                  </BarChart>
                </ResponsiveContainer>
              ) : (
                <div className="h-full flex items-center justify-center text-muted-foreground text-sm">
                  Нет данных о расходе токенов
                </div>
              )}
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Cpu className="w-5 h-5 text-muted-foreground" />
              Итого за 30 дней
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full bg-blue-500" />
                  <span className="text-sm">DeepSeek</span>
                </div>
                <span className="font-semibold">{deepseekTotal.toFixed(2)} ₽</span>
              </div>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <div className="w-3 h-3 rounded-full bg-emerald-500" />
                  <span className="text-sm">GPT-4o</span>
                </div>
                <span className="font-semibold">{gpt4oTotal.toFixed(2)} ₽</span>
              </div>
              <div className="border-t pt-3 flex items-center justify-between">
                <span className="text-sm font-medium">Всего</span>
                <span className="font-bold text-lg">{(deepseekTotal + gpt4oTotal).toFixed(2)} ₽</span>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
