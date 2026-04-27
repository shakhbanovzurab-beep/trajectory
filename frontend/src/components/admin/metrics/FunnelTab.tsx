import { useQuery } from '@tanstack/react-query'
import { adminApi, type FunnelStage } from '@/src/lib/adminApi'
import { BarChart, Bar, XAxis, YAxis, Tooltip, ResponsiveContainer, LabelList } from '@/src/lib/charts'

interface Props { period: number }

function FunnelBar({ stages }: { stages: FunnelStage[] }) {
  const data = stages.map((s) => ({ name: s.label, count: s.count, rate: s.rate }))
  return (
    <ResponsiveContainer width="100%" height={260}>
      <BarChart data={data} layout="vertical" margin={{ left: 120, right: 40 }}>
        <XAxis type="number" tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} />
        <YAxis dataKey="name" type="category" tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }} width={116} />
        <Tooltip
          formatter={(v: number) => [v.toLocaleString(), 'Пользователей']}
          contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8 }}
        />
        <Bar dataKey="count" fill="hsl(var(--primary))" radius={4}>
          <LabelList dataKey="rate" position="right" formatter={(v: number) => `${v}%`} style={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }} />
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  )
}

export default function FunnelTab({ period }: Props) {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-funnel', period],
    queryFn: () => adminApi.getFunnel(period),
  })

  if (isLoading) return <div className="py-8 text-center text-muted-foreground text-sm">Загрузка...</div>
  if (!data?.length) return <div className="py-8 text-center text-muted-foreground text-sm">Нет данных</div>

  return (
    <div className="space-y-4">
      <h3 className="font-semibold text-sm">Воронка конверсии</h3>
      <FunnelBar stages={data} />
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        {data.map((s) => (
          <div key={s.label} className="rounded-lg border bg-card p-3 text-center">
            <p className="text-xs text-muted-foreground mb-1">{s.label}</p>
            <p className="font-bold text-lg">{s.count.toLocaleString()}</p>
            <p className="text-xs text-muted-foreground">{s.rate}%</p>
          </div>
        ))}
      </div>
    </div>
  )
}
