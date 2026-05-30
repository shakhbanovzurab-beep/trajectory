import { useState, useEffect, useCallback } from 'react'
import { adminApi, AnalyticsData } from '@/src/lib/adminApi'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Button } from '@/src/components/ui/button'
import { cn } from '@/src/lib/utils'
import {
  Eye, Users, Clock, MousePointerClick, Monitor, Smartphone, Tablet,
  Globe, BarChart3, TrendingUp, Palette, Wifi, ArrowUpRight, RefreshCw,
} from 'lucide-react'

function StatCard({ title, value, sub, icon: Icon, color }: {
  title: string; value: string | number; sub?: string; icon: any; color: string
}) {
  return (
    <Card>
      <CardContent className="p-4">
        <div className="flex items-center justify-between">
          <div>
            <p className="text-xs text-muted-foreground font-medium">{title}</p>
            <p className="text-2xl font-bold mt-1">{value}</p>
            {sub && <p className="text-xs text-muted-foreground mt-0.5">{sub}</p>}
          </div>
          <div className={cn("size-10 rounded-xl flex items-center justify-center", color)}>
            <Icon className="size-5" />
          </div>
        </div>
      </CardContent>
    </Card>
  )
}

function BarList({ items, label }: { items: { name: string; count: number }[]; label: string }) {
  const max = Math.max(...items.map(i => i.count), 1)
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold">{label}</CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {items.length === 0 && <p className="text-xs text-muted-foreground">Нет данных</p>}
        {items.map((item) => (
          <div key={item.name}>
            <div className="flex items-center justify-between text-xs mb-1">
              <span className="truncate flex-1 mr-2">{item.name || '—'}</span>
              <span className="font-mono font-medium shrink-0">{item.count}</span>
            </div>
            <div className="h-1.5 bg-muted rounded-full overflow-hidden">
              <div
                className="h-full bg-primary rounded-full transition-all"
                style={{ width: `${(item.count / max) * 100}%` }}
              />
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

function MiniChart({ data, label }: { data: { date: string; views: number; sessions: number }[]; label: string }) {
  if (!data.length) return null
  const maxV = Math.max(...data.map(d => d.views), 1)
  const barW = Math.max(100 / data.length - 1, 2)

  return (
    <Card className="col-span-full">
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold">{label}</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex items-end gap-[2px] h-32">
          {data.map((d) => (
            <div key={d.date} className="flex-1 flex flex-col items-center group relative">
              <div
                className="w-full bg-primary/80 rounded-t transition-all hover:bg-primary min-h-[2px]"
                style={{ height: `${(d.views / maxV) * 100}%` }}
              />
              <div className="absolute -top-8 left-1/2 -translate-x-1/2 bg-popover border rounded px-1.5 py-0.5 text-[10px] whitespace-nowrap opacity-0 group-hover:opacity-100 pointer-events-none z-10 shadow">
                {d.date}: {d.views} просм. / {d.sessions} сесс.
              </div>
            </div>
          ))}
        </div>
        <div className="flex justify-between mt-1 text-[10px] text-muted-foreground">
          <span>{data[0]?.date}</span>
          <span>{data[data.length - 1]?.date}</span>
        </div>
      </CardContent>
    </Card>
  )
}

function HourlyChart({ data }: { data: { hour: number; count: number }[] }) {
  const full = Array.from({ length: 24 }, (_, h) => {
    const found = data.find(d => d.hour === h)
    return { hour: h, count: found?.count || 0 }
  })
  const max = Math.max(...full.map(d => d.count), 1)

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold">Активность по часам</CardTitle>
      </CardHeader>
      <CardContent>
        <div className="flex items-end gap-[1px] h-20">
          {full.map((d) => (
            <div key={d.hour} className="flex-1 flex flex-col items-center group relative">
              <div
                className="w-full bg-primary/60 rounded-t hover:bg-primary min-h-[1px]"
                style={{ height: `${(d.count / max) * 100}%` }}
              />
              <div className="absolute -top-6 left-1/2 -translate-x-1/2 bg-popover border rounded px-1 py-0.5 text-[9px] opacity-0 group-hover:opacity-100 pointer-events-none z-10 shadow whitespace-nowrap">
                {d.hour}:00 · {d.count}
              </div>
            </div>
          ))}
        </div>
        <div className="flex justify-between mt-1 text-[10px] text-muted-foreground">
          <span>00:00</span>
          <span>12:00</span>
          <span>23:00</span>
        </div>
      </CardContent>
    </Card>
  )
}

const deviceIcons: Record<string, any> = { desktop: Monitor, mobile: Smartphone, tablet: Tablet }
const deviceColors: Record<string, string> = {
  desktop: 'bg-blue-500', mobile: 'bg-green-500', tablet: 'bg-orange-500',
}

function DevicePie({ devices }: { devices: { type: string; count: number }[] }) {
  const total = devices.reduce((a, b) => a + b.count, 0) || 1
  const icons = deviceIcons
  const colors = deviceColors

  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-semibold">Устройства</CardTitle>
      </CardHeader>
      <CardContent className="space-y-3">
        {devices.map((d) => {
          const Icon = icons[d.type] || Monitor
          const pct = Math.round((d.count / total) * 100)
          return (
            <div key={d.type} className="flex items-center gap-3">
              <div className={cn("size-8 rounded-lg flex items-center justify-center text-white", colors[d.type] || 'bg-gray-500')}>
                <Icon className="size-4" />
              </div>
              <div className="flex-1">
                <div className="flex items-center justify-between text-xs mb-1">
                  <span className="capitalize font-medium">{d.type}</span>
                  <span className="font-mono">{pct}% ({d.count})</span>
                </div>
                <div className="h-1.5 bg-muted rounded-full overflow-hidden">
                  <div className={cn("h-full rounded-full", colors[d.type] || 'bg-gray-500')} style={{ width: `${pct}%` }} />
                </div>
              </div>
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}

export default function AdminAnalytics() {
  const [data, setData] = useState<AnalyticsData | null>(null)
  const [loading, setLoading] = useState(true)
  const [days, setDays] = useState(30)

  const load = useCallback(() => {
    setLoading(true)
    adminApi.getAnalytics(days)
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [days])

  // react-doctor-disable-next-line react-doctor/no-derived-state -- async/derived server data or DOM measurement, not statically initialisable
  useEffect(() => { load() }, [load])

  if (loading && !data) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full size-8 border-b-2 border-primary" />
      </div>
    )
  }

  if (!data) return <p className="text-center text-muted-foreground p-8">Нет данных</p>

  const s = data.summary

  return (
    <div className="space-y-6 h-full overflow-y-auto">
      {/* Header */}
      <div className="flex items-center justify-between flex-wrap gap-3">
        <h1 className="text-xl font-bold">Аналитика посещений</h1>
        <div className="flex items-center gap-2">
          <div className="flex rounded-lg border overflow-hidden">
            {[7, 14, 30, 90].map((d) => (
              <button type="button"
                key={d}
                onClick={() => setDays(d)}
                className={cn(
                  "px-3 py-1.5 text-xs font-medium transition-colors",
                  days === d ? "bg-primary text-primary-foreground" : "hover:bg-muted"
                )}
              >
                {d}д
              </button>
            ))}
          </div>
          <Button variant="outline" size="icon" className="size-8" onClick={load}>
            <RefreshCw className={cn("size-4", loading && "animate-spin")} />
          </Button>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <StatCard title="Просмотры" value={s.total_views.toLocaleString()} sub={`Сегодня: ${s.today_views}`} icon={Eye} color="bg-blue-500/10 text-blue-500" />
        <StatCard title="Сессии" value={s.unique_sessions.toLocaleString()} sub={`Сегодня: ${s.today_sessions}`} icon={MousePointerClick} color="bg-green-500/10 text-green-500" />
        <StatCard title="Пользователи" value={s.unique_users.toLocaleString()} icon={Users} color="bg-purple-500/10 text-purple-500" />
        <StatCard title="Ср. время" value={s.avg_duration > 0 ? `${Math.floor(s.avg_duration / 60)}м ${Math.round(s.avg_duration % 60)}с` : '—'} sub={`Отказы: ${s.bounce_rate}%`} icon={Clock} color="bg-orange-500/10 text-orange-500" />
      </div>

      {/* Views Chart */}
      <MiniChart data={data.views_per_day} label="Просмотры по дням" />

      {/* Grid */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {/* Top Pages */}
        <BarList
          label="Популярные страницы"
          items={data.top_pages.map(p => ({ name: p.path, count: p.count }))}
        />

        {/* Devices */}
        <DevicePie devices={data.devices} />

        {/* Hourly */}
        <HourlyChart data={data.hourly} />

        {/* Browsers */}
        <BarList
          label="Браузеры"
          items={data.browsers.map(b => ({ name: b.name, count: b.count }))}
        />

        {/* OS */}
        <BarList
          label="Операционные системы"
          items={data.os.map(o => ({ name: o.name, count: o.count }))}
        />

        {/* Screens */}
        <BarList
          label="Разрешения экранов"
          items={data.screens.map(s => ({ name: s.resolution, count: s.count }))}
        />

        {/* Languages */}
        <BarList
          label="Языки"
          items={data.languages.map(l => ({ name: l.lang, count: l.count }))}
        />

        {/* Timezones */}
        <BarList
          label="Часовые пояса"
          items={data.timezones.map(t => ({ name: t.tz, count: t.count }))}
        />

        {/* Referrers */}
        <BarList
          label="Источники переходов"
          items={data.referrers.map(r => ({ name: r.url, count: r.count }))}
        />

        {/* PWA / Browser */}
        <BarList
          label="PWA / Браузер"
          items={data.pwa.map(p => ({ name: p.mode === 'standalone' ? 'PWA' : 'Браузер', count: p.count }))}
        />

        {/* Themes */}
        <BarList
          label="Тема интерфейса"
          items={data.themes.map(t => ({ name: t.theme === 'dark' ? 'Тёмная' : 'Светлая', count: t.count }))}
        />

        {/* Connection */}
        <BarList
          label="Тип подключения"
          items={data.connections.map(c => ({ name: c.type, count: c.count }))}
        />

        {/* UTM Sources */}
        {data.utm.length > 0 && (
          <BarList
            label="UTM-источники"
            items={data.utm.map(u => ({ name: u.source, count: u.count }))}
          />
        )}

        {/* IP Addresses */}
        <BarList
          label="IP-адреса (топ 20)"
          items={data.ips.map(ip => ({ name: ip.ip, count: ip.count }))}
        />
      </div>
    </div>
  )
}
