import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { adminApi, type RFMEntry } from '@/src/lib/adminApi'
import { PieChart, Pie, Cell, Tooltip, ResponsiveContainer, Legend } from '@/src/lib/charts'

const SEGMENT_COLORS: Record<string, string> = {
  Champions: '#22c55e',
  Loyal: '#3b82f6',
  'Potential Loyalists': '#8b5cf6',
  New: '#f59e0b',
  'At Risk': '#f97316',
  Lost: '#ef4444',
  Others: '#6b7280',
}

function SegmentPie({ dist }: { dist: Record<string, number> }) {
  const pieData = Object.entries(dist).map(([name, value]) => ({ name, value }))
  return (
    <ResponsiveContainer width="100%" height={220}>
      <PieChart>
        <Pie data={pieData} dataKey="value" nameKey="name" cx="50%" cy="50%" outerRadius={80} label={({ name, percent }) => `${name} ${(percent * 100).toFixed(0)}%`} labelLine={false}>
          {pieData.map((entry) => (
            <Cell key={entry.name} fill={SEGMENT_COLORS[entry.name] ?? '#6b7280'} />
          ))}
        </Pie>
        <Tooltip contentStyle={{ backgroundColor: 'hsl(var(--card))', border: '1px solid hsl(var(--border))', borderRadius: 8 }} />
        <Legend />
      </PieChart>
    </ResponsiveContainer>
  )
}

function UserTable({ users, segment }: { users: RFMEntry[]; segment: string }) {
  const filtered = segment === 'all' ? users : users.filter((u) => u.segment === segment)
  return (
    <div className="overflow-x-auto mt-2">
      <table className="w-full text-xs border-collapse">
        <thead>
          <tr className="border-b border-border text-muted-foreground">
            <th className="text-left p-2">Пользователь</th>
            <th className="p-2 text-center">R</th>
            <th className="p-2 text-center">F</th>
            <th className="p-2 text-center">M</th>
            <th className="p-2 text-center">Сегмент</th>
            <th className="p-2 text-right">Рецентность, дн.</th>
          </tr>
        </thead>
        <tbody>
          {filtered.slice(0, 50).map((u) => (
            <tr key={u.user_id} className="border-b border-border/30 hover:bg-muted/30">
              <td className="p-2">
                <p className="font-medium">{u.name}</p>
                <p className="text-muted-foreground">{u.email}</p>
              </td>
              <td className="p-2 text-center font-bold" style={{ color: u.r_score >= 4 ? '#22c55e' : u.r_score <= 2 ? '#ef4444' : undefined }}>{u.r_score}</td>
              <td className="p-2 text-center font-bold">{u.f_score}</td>
              <td className="p-2 text-center font-bold">{u.m_score}</td>
              <td className="p-2 text-center">
                <span className="px-2 py-0.5 rounded-full text-xs font-medium" style={{ backgroundColor: `${SEGMENT_COLORS[u.segment] ?? '#6b7280'}20`, color: SEGMENT_COLORS[u.segment] ?? '#6b7280' }}>
                  {u.segment}
                </span>
              </td>
              <td className="p-2 text-right text-muted-foreground">{u.recency_days.toFixed(0)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  )
}

interface Props { rfmSegment: 'b2c' | 'b2b' }

export default function RFMTab({ rfmSegment }: Props) {
  const [selectedSeg, setSelectedSeg] = useState('all')
  const { data, isLoading } = useQuery({
    queryKey: ['admin-rfm', rfmSegment],
    queryFn: () => adminApi.getRFM(rfmSegment),
  })

  if (isLoading) return <div className="py-8 text-center text-muted-foreground text-sm">Загрузка...</div>
  if (!data) return null

  const segments = ['all', ...Object.keys(data.segment_distribution)]

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2 flex-wrap">
        <h3 className="font-semibold text-sm">RFM-сегментация</h3>
        <span className="text-xs text-muted-foreground">(всего: {data.total})</span>
      </div>
      <div className="grid md:grid-cols-2 gap-4">
        <SegmentPie dist={data.segment_distribution} />
        <div className="space-y-2">
          {Object.entries(data.segment_distribution).map(([seg, cnt]) => (
            <div key={seg} className="flex items-center gap-2 text-sm">
              <span className="size-3 rounded-full shrink-0" style={{ backgroundColor: SEGMENT_COLORS[seg] ?? '#6b7280' }} />
              <span className="flex-1">{seg}</span>
              <span className="font-medium">{cnt}</span>
            </div>
          ))}
        </div>
      </div>
      <div className="flex gap-1 flex-wrap">
        {segments.map((s) => (
          <button type="button"
            key={s}
            onClick={() => setSelectedSeg(s)}
            className={`text-xs px-2 py-1 rounded-full border transition-colors ${selectedSeg === s ? 'bg-primary text-primary-foreground border-primary' : 'border-border text-muted-foreground hover:bg-muted'}`}
          >
            {s === 'all' ? 'Все' : s}
          </button>
        ))}
      </div>
      <UserTable users={data.users} segment={selectedSeg} />
    </div>
  )
}
