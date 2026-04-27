import { useQuery } from '@tanstack/react-query'
import { adminApi } from '@/src/lib/adminApi'
import MetricCard from './MetricCard'
import {
  AreaChart, Area, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from '@/src/lib/charts'

interface Props { period: number }

const MONTH_LABELS: Record<string, string> = {
  '01': 'Янв', '02': 'Фев', '03': 'Мар', '04': 'Апр',
  '05': 'Май', '06': 'Июн', '07': 'Июл', '08': 'Авг',
  '09': 'Сен', '10': 'Окт', '11': 'Ноя', '12': 'Дек',
}
function fmtMonth(m: string) { return MONTH_LABELS[m.slice(5)] ?? m.slice(5) }
function fmtRub(n: number) { return `${Math.round(n).toLocaleString('ru')} ₽` }

function MRRTrend({ data }: { data: { month: string; mrr: number }[] }) {
  const formatted = data.map(d => ({ ...d, month: fmtMonth(d.month) }))
  return (
    <ResponsiveContainer width="100%" height={200}>
      <AreaChart data={formatted}>
        <defs>
          <linearGradient id="mrrGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.4} />
            <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
        <XAxis dataKey="month" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
        <YAxis tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
        <Tooltip formatter={(v: number) => [`${v.toFixed(2)} $`, 'MRR']} contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8 }} />
        <Area type="monotone" dataKey="mrr" stroke="hsl(var(--primary))" fill="url(#mrrGrad)" name="MRR" />
      </AreaChart>
    </ResponsiveContainer>
  )
}

function RevenueBar({ data, b2bPrice }: { data: { month: string; mrr: number }[]; b2bPrice: number }) {
  const formatted = data.map(d => ({
    month: fmtMonth(d.month),
    revenue: Math.round(d.mrr * b2bPrice),
  }))
  return (
    <ResponsiveContainer width="100%" height={200}>
      <BarChart data={formatted}>
        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
        <XAxis dataKey="month" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
        <YAxis tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
        <Tooltip formatter={(v: number) => [`${v.toLocaleString('ru')} ₽`, 'Выручка']} contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8 }} />
        <Bar dataKey="revenue" fill="hsl(var(--primary))" radius={4} name="Выручка" />
      </BarChart>
    </ResponsiveContainer>
  )
}

export default function B2BTab({ period }: Props) {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-b2b', period],
    queryFn: () => adminApi.getB2BMetrics(period),
  })

  if (isLoading) return <div className="py-8 text-center text-muted-foreground text-sm">Загрузка...</div>
  if (!data) return null

  const estimatedMRR = data.active_subscriptions > 0
    ? data.mrr
    : data.active_employers * 0

  return (
    <div className="space-y-6">
      {/* KPI-карточки */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <MetricCard label="MRR" value={`$${data.mrr.toFixed(0)}`} trend={data.mrr > 0 ? 'up' : 'neutral'} />
        <MetricCard label="ARR" value={`$${data.arr.toFixed(0)}`} />
        <MetricCard label="ARPU" value={`$${data.arpu.toFixed(2)}`} />
        <MetricCard label="Подписок" value={data.active_subscriptions} />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <MetricCard label="Отток работодателей" value={`${data.employer_churn_rate}%`} trend={data.employer_churn_rate > 5 ? 'down' : 'up'} />
        <MetricCard label="Потерянный MRR" value={`$${data.churn_revenue.toFixed(0)}`} trend="down" />
        <MetricCard label="LTV" value={data.ltv > 0 ? `$${data.ltv.toFixed(0)}` : '—'} />
        <MetricCard label="Burn Rate / мес" value={`$${data.burn_rate_monthly.toFixed(2)}`} />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <MetricCard label="Активных работодателей" value={data.active_employers} />
        <MetricCard label="Цикл продаж" value={data.sales_cycle_days != null ? `${data.sales_cycle_days}д` : '—'} />
        <MetricCard label="Vacancy Fill Rate" value={`${data.vacancy_fill_rate}%`} />
        <MetricCard label="Кандидатов / вакансия" value={data.avg_candidates_per_vacancy.toFixed(1)} />
      </div>

      {/* MRR тренд + Выручка */}
      <div className="grid md:grid-cols-2 gap-4">
        <div className="rounded-lg border bg-card p-4">
          <h4 className="text-sm font-semibold mb-3">MRR по месяцам ($)</h4>
          <MRRTrend data={data.mrr_trend} />
        </div>
        <div className="rounded-lg border bg-card p-4">
          <h4 className="text-sm font-semibold mb-3">Выручка (₽)</h4>
          <RevenueBar data={data.mrr_trend} b2bPrice={data.b2b_price_rub} />
        </div>
      </div>

      {/* Подписка */}
      <div className="rounded-lg border bg-card p-4 flex items-center gap-4">
        <div>
          <p className="text-xs text-muted-foreground">Тариф B2B</p>
          <p className="text-2xl font-bold">{fmtRub(data.b2b_price_rub)}<span className="text-sm font-normal text-muted-foreground">/мес</span></p>
        </div>
      </div>
    </div>
  )
}
