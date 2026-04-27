import { useState } from 'react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, Cell } from '@/src/lib/charts'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { useAppStore } from '@/src/lib/store'

interface SkillData {
  name: string
  count: number
  avgSalary: number
  vacanciesWithSalary?: number
}

function formatSalary(val: number) {
  if (val >= 1000000) return `${(val / 1000000).toFixed(1)}М`
  if (val >= 1000) return `${Math.round(val / 1000)}к`
  return String(val)
}

function CustomTooltip({ active, payload, language }: any) {
  if (!active || !payload?.length) return null
  const d = payload[0].payload as SkillData
  const ru = language === 'ru'
  return (
    <div className="bg-popover border rounded-lg px-3 py-2.5 shadow-lg text-sm space-y-1.5">
      <p className="font-semibold">{d.name}</p>
      <div className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs">
        <span className="text-muted-foreground">{ru ? 'Средняя зарплата' : 'Average salary'}</span>
        <span className="font-medium text-right">{d.avgSalary > 0 ? `${formatSalary(d.avgSalary)} ₽` : '—'}</span>
        <span className="text-muted-foreground">{ru ? 'Упоминаний' : 'Mentions'}</span>
        <span className="font-medium text-right">{d.count.toLocaleString()}</span>
        {d.vacanciesWithSalary !== undefined && (
          <>
            <span className="text-muted-foreground">{ru ? 'С зарплатой' : 'With salary'}</span>
            <span className="font-medium text-right">{d.vacanciesWithSalary}</span>
          </>
        )}
      </div>
    </div>
  )
}

const BAR_COLORS = [
  '#3b82f6', '#6366f1', '#8b5cf6', '#a855f7', '#d946ef',
  '#ec4899', '#f43f5e', '#f97316', '#eab308', '#10b981',
]

export default function SkillsSalaryChart({ data }: { data: SkillData[] }) {
  const { language } = useAppStore()
  const ru = language === 'ru'

  const [hoveredIndex, setHoveredIndex] = useState<number | null>(null)

  const sorted = [...data]
    .filter(d => d.avgSalary > 0)
    .sort((a, b) => b.avgSalary - a.avgSalary)

  return (
    <Card className="col-span-1">
      <CardHeader className="pb-2">
        <CardTitle className="text-base font-semibold">
          {ru ? 'Топ навыков vs Средняя зарплата' : 'Top skills vs Average salary'}
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          {ru ? 'Средняя зарплата по навыкам, отсортировано по убыванию' : 'Average salary by skill, sorted descending'}
        </p>
      </CardHeader>
      <CardContent>
        <div className="h-[360px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart
              data={sorted}
              layout="vertical"
              margin={{ left: 0, right: 50, top: 4, bottom: 4 }}
              barCategoryGap="18%"
            >
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="hsl(var(--border))" />
              <XAxis
                type="number"
                tickFormatter={(v) => `${formatSalary(v)} ₽`}
                tick={{ fontSize: 11, fill: 'hsl(var(--muted-foreground))' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                dataKey="name"
                type="category"
                tick={{ fontSize: 12, fill: 'hsl(var(--foreground))' }}
                width={90}
                axisLine={false}
                tickLine={false}
              />
              <Tooltip content={<CustomTooltip language={language} />} cursor={{ fill: 'hsl(var(--muted))', opacity: 0.3 }} />
              <Bar
                dataKey="avgSalary"
                radius={[0, 6, 6, 0]}
                onMouseEnter={(_, i) => setHoveredIndex(i)}
                onMouseLeave={() => setHoveredIndex(null)}
                label={{
                  position: 'right',
                  formatter: (val: number) => `${formatSalary(val)} ₽`,
                  fill: 'hsl(var(--muted-foreground))',
                  fontSize: 11,
                }}
              >
                {sorted.map((entry, index) => (
                  <Cell
                    key={entry.name}
                    fill={BAR_COLORS[index % BAR_COLORS.length]}
                    opacity={hoveredIndex !== null && hoveredIndex !== index ? 0.3 : 1}
                    style={{ transition: 'opacity 0.15s' }}
                  />
                ))}
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>

        <div className="flex flex-wrap gap-x-4 gap-y-1 mt-3 pt-3 border-t">
          {sorted.slice(0, 5).map((d, i) => (
            <div key={d.name} className="flex items-center gap-1.5 text-xs text-muted-foreground">
              <span className="w-2 h-2 rounded-sm shrink-0" style={{ backgroundColor: BAR_COLORS[i] }} />
              <span>{d.name}: <span className="text-foreground font-medium">{d.count.toLocaleString()}</span> {ru ? 'вакансий' : 'vacancies'}</span>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  )
}
