import { useQuery } from '@tanstack/react-query'
import { adminApi } from '@/src/lib/adminApi'
import MetricCard from './MetricCard'
import {
  AreaChart, Area, BarChart, Bar, LineChart, Line,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Legend,
} from '@/src/lib/charts'

interface Props { period: number }

const MONTH_LABELS: Record<string, string> = {
  '01': 'Янв', '02': 'Фев', '03': 'Мар', '04': 'Апр',
  '05': 'Май', '06': 'Июн', '07': 'Июл', '08': 'Авг',
  '09': 'Сен', '10': 'Окт', '11': 'Ноя', '12': 'Дек',
}
function fmtMonth(m: string) { return MONTH_LABELS[m.slice(5)] ?? m.slice(5) }
function fmtRub(n: number) { return `${Math.round(n).toLocaleString('ru')} ₽` }

function DAUMauChart({ data }: { data: { month: string; ratio: number }[] }) {
  const formatted = data.map(d => ({ ...d, month: fmtMonth(d.month) }))
  return (
    <ResponsiveContainer width="100%" height={200}>
      <LineChart data={formatted}>
        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
        <XAxis dataKey="month" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
        <YAxis tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} unit="%" domain={[0, 'auto']} />
        <Tooltip formatter={(v: number) => [`${v}%`, 'DAU/MAU']} contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8 }} />
        <Line type="monotone" dataKey="ratio" stroke="hsl(var(--primary))" strokeWidth={2} dot={{ r: 4, fill: 'hsl(var(--primary))' }} name="DAU/MAU" />
      </LineChart>
    </ResponsiveContainer>
  )
}

function UserGrowthChart({ data }: { data: { month: string; new_users: number; returning_users: number }[] }) {
  const formatted = data.map(d => ({ ...d, month: fmtMonth(d.month) }))
  return (
    <ResponsiveContainer width="100%" height={200}>
      <AreaChart data={formatted}>
        <defs>
          <linearGradient id="retGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="hsl(220 70% 70%)" stopOpacity={0.5} />
            <stop offset="95%" stopColor="hsl(220 70% 70%)" stopOpacity={0.05} />
          </linearGradient>
          <linearGradient id="newGrad" x1="0" y1="0" x2="0" y2="1">
            <stop offset="5%" stopColor="hsl(var(--primary))" stopOpacity={0.5} />
            <stop offset="95%" stopColor="hsl(var(--primary))" stopOpacity={0.05} />
          </linearGradient>
        </defs>
        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
        <XAxis dataKey="month" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
        <YAxis tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
        <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8 }} />
        <Legend wrapperStyle={{ fontSize: 11 }} />
        <Area type="monotone" dataKey="returning_users" stackId="1" stroke="hsl(220 70% 70%)" fill="url(#retGrad)" name="Возвращающиеся" />
        <Area type="monotone" dataKey="new_users" stackId="1" stroke="hsl(var(--primary))" fill="url(#newGrad)" name="Новые пользователи" />
      </AreaChart>
    </ResponsiveContainer>
  )
}

function ChannelsChart({ data }: { data: { channel: string; sessions: number; pct: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={Math.max(160, data.length * 38)}>
      <BarChart data={data} layout="vertical" margin={{ left: 120, right: 60 }}>
        <XAxis type="number" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} hide />
        <YAxis dataKey="channel" type="category" tick={{ fontSize: 11, fill: 'hsl(var(--foreground))' }} width={116} />
        <Tooltip formatter={(v: number, n: string) => [v, n === 'sessions' ? 'Сессии' : n]} contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8 }} />
        <Bar dataKey="sessions" fill="hsl(var(--primary))" radius={4} name="Сессии">
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

function MAUTrendChart({ data }: { data: { month: string; mau: number }[] }) {
  const formatted = data.map(d => ({ ...d, month: fmtMonth(d.month) }))
  return (
    <ResponsiveContainer width="100%" height={200}>
      <LineChart data={formatted}>
        <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
        <XAxis dataKey="month" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
        <YAxis tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
        <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8 }} />
        <Line type="monotone" dataKey="mau" stroke="hsl(var(--primary))" strokeWidth={2} dot={{ r: 4, fill: 'hsl(var(--primary))' }} name="MAU" />
      </LineChart>
    </ResponsiveContainer>
  )
}

function FeatureBar({ data }: { data: { event_type: string; count: number }[] }) {
  return (
    <ResponsiveContainer width="100%" height={180}>
      <BarChart data={data} layout="vertical" margin={{ left: 100, right: 20 }}>
        <XAxis type="number" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} />
        <YAxis dataKey="event_type" type="category" tick={{ fontSize: 10, fill: 'hsl(var(--muted-foreground))' }} width={96} />
        <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8 }} />
        <Bar dataKey="count" fill="hsl(var(--primary))" radius={3} name="Событий" />
      </BarChart>
    </ResponsiveContainer>
  )
}

export default function B2CTab({ period }: Props) {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-b2c', period],
    queryFn: () => adminApi.getB2CMetrics(period),
  })

  if (isLoading) return <div className="py-8 text-center text-muted-foreground text-sm">Загрузка...</div>
  if (!data) return null

  const latestMAU = data.mau_trend?.at(-1)?.mau ?? 0
  const lastRatio = data.dau_mau_trend?.at(-1)?.ratio ?? 0
  const avgDAU = lastRatio ? Math.round(latestMAU * (lastRatio / 100)) : 0

  return (
    <div className="space-y-6">
      {/* KPI-карточки */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <MetricCard label="MAU" value={latestMAU.toLocaleString('ru')} trend="up" />
        <MetricCard label="DAU (ср.)" value={avgDAU.toLocaleString('ru')} />
        <MetricCard label="Retention D7" value={`${data.retention.d7}%`} trend={data.retention.d7 > 15 ? 'up' : 'down'} />
        <MetricCard label="Отток/мес" value={`${data.churn_rate_monthly}%`} trend={data.churn_rate_monthly > 10 ? 'down' : 'neutral'} />
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <MetricCard label="Всего пользователей" value={data.total_users.toLocaleString('ru')} />
        <MetricCard label={`Новых за ${period}д`} value={data.new_users.toLocaleString('ru')} trend="up" />
        <MetricCard label="LTV (оценка)" value={fmtRub(data.ltv_rub)} />
        <MetricCard label="Подписка B2C" value={fmtRub(data.b2c_price_rub)} />
      </div>

      {/* Тренд DAU/MAU + Рост пользователей */}
      <div className="grid md:grid-cols-2 gap-4">
        <div className="rounded-lg border bg-card p-4">
          <h4 className="text-sm font-semibold mb-3">Тренд DAU/MAU (%)</h4>
          <DAUMauChart data={data.dau_mau_trend ?? []} />
        </div>
        <div className="rounded-lg border bg-card p-4">
          <h4 className="text-sm font-semibold mb-3">Рост пользователей</h4>
          <UserGrowthChart data={data.user_growth_trend ?? []} />
        </div>
      </div>

      {/* Тренд MAU + Каналы привлечения */}
      <div className="grid md:grid-cols-2 gap-4">
        <div className="rounded-lg border bg-card p-4">
          <h4 className="text-sm font-semibold mb-3">Тренд MAU (12 месяцев)</h4>
          <MAUTrendChart data={data.mau_trend ?? []} />
        </div>
        <div className="rounded-lg border bg-card p-4">
          <h4 className="text-sm font-semibold mb-3">Каналы привлечения</h4>
          {data.acquisition_channels.length > 0 ? (
            <div className="space-y-2">
              {data.acquisition_channels.map(ch => (
                <div key={ch.channel} className="flex items-center gap-3">
                  <span className="text-sm w-36 truncate shrink-0">{ch.channel}</span>
                  <div className="flex-1 bg-muted rounded-full h-2 overflow-hidden">
                    <div className="h-2 rounded-full bg-primary" style={{ width: `${ch.pct}%` }} />
                  </div>
                  <span className="text-sm font-semibold w-10 text-right">{ch.pct}%</span>
                  <span className="text-xs text-muted-foreground w-14 text-right">{ch.sessions.toLocaleString('ru')}</span>
                </div>
              ))}
            </div>
          ) : (
            <ChannelsChart data={data.acquisition_channels} />
          )}
        </div>
      </div>

      {/* Использование функций */}
      <div className="grid md:grid-cols-2 gap-4">
        <div className="rounded-lg border bg-card p-4">
          <h4 className="text-sm font-semibold mb-3">Использование функций</h4>
          <FeatureBar data={data.feature_usage} />
        </div>
        <div className="rounded-lg border bg-card p-4">
          <h4 className="text-sm font-semibold mb-3">Дополнительные метрики</h4>
          <div className="space-y-2">
            <MetricCard label="Retention D1" value={`${data.retention.d1}%`} />
            <MetricCard label="Retention D30" value={`${data.retention.d30}%`} />
            <MetricCard label="TTFV (дней)" value={data.ttfv_days != null ? `${data.ttfv_days}д` : '—'} />
            <MetricCard label="Search Success Rate" value={`${data.search_success_rate}%`} />
            <MetricCard label="Application Rate" value={`${data.application_rate}%`} />
            <MetricCard label="Верифицировано" value={data.verified_users.toLocaleString('ru')} />
          </div>
        </div>
      </div>

      {/* UTM-таблица */}
      {data.utm_campaigns.length > 0 && (
        <div className="rounded-lg border bg-card p-4">
          <h4 className="text-sm font-semibold mb-3">UTM-кампании (топ-20)</h4>
          <div className="overflow-x-auto">
            <table className="w-full text-xs border-collapse">
              <thead>
                <tr className="border-b border-border text-muted-foreground">
                  <th className="text-left p-2">Источник</th>
                  <th className="text-left p-2">Канал</th>
                  <th className="text-left p-2">Кампания</th>
                  <th className="p-2 text-right">Сессии</th>
                  <th className="p-2 text-right">Польз.</th>
                </tr>
              </thead>
              <tbody>
                {data.utm_campaigns.map((row) => (
                  <tr key={`${row.source}-${row.medium}-${row.campaign}`} className="border-b border-border/30 hover:bg-muted/30">
                    <td className="p-2">{row.source ?? '—'}</td>
                    <td className="p-2 text-muted-foreground">{row.medium ?? '—'}</td>
                    <td className="p-2 text-muted-foreground">{row.campaign ?? '—'}</td>
                    <td className="p-2 text-right font-medium">{row.sessions}</td>
                    <td className="p-2 text-right text-muted-foreground">{row.users}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  )
}
