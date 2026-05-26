import { useState, useCallback } from 'react'
import { PieChart, Pie, Cell, ResponsiveContainer, Sector } from '@/src/lib/charts'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { cn } from '@/src/lib/utils'
import { useAppStore } from '@/src/lib/store'

const COLORS = [
  '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6', '#ec4899',
  '#06b6d4', '#f97316', '#14b8a6', '#e11d48', '#6366f1',
  '#84cc16', '#a855f7',
]

interface DataItem {
  name: string
  value: number
}

function renderActiveShape(props: any) {
  const {
    cx, cy, innerRadius, outerRadius, startAngle, endAngle,
    fill, payload, percent, value,
  } = props

  return (
    <g>
      <text x={cx} y={cy - 8} textAnchor="middle" fill="currentColor" className="text-sm font-semibold" style={{ fontSize: 14 }}>
        {payload.name}
      </text>
      <text x={cx} y={cy + 14} textAnchor="middle" fill="currentColor" style={{ fontSize: 12, opacity: 0.6 }}>
        {value} ({(percent * 100).toFixed(1)}%)
      </text>
      <Sector
        cx={cx}
        cy={cy}
        innerRadius={innerRadius - 4}
        outerRadius={outerRadius + 8}
        startAngle={startAngle}
        endAngle={endAngle}
        fill={fill}
      />
      <Sector
        cx={cx}
        cy={cy}
        innerRadius={outerRadius + 12}
        outerRadius={outerRadius + 16}
        startAngle={startAngle}
        endAngle={endAngle}
        fill={fill}
        opacity={0.3}
      />
    </g>
  )
}

export default function DirectionDistribution({ data }: { data: DataItem[] }) {
  const { language } = useAppStore()
  const ru = language === 'ru'

  const [activeIndex, setActiveIndex] = useState(0)
  const [hoveredLegend, setHoveredLegend] = useState<number | null>(null)

  const onPieEnter = useCallback((_: any, index: number) => {
    setActiveIndex(index)
  }, [])

  const total = data.reduce((sum, d) => sum + d.value, 0)

  const sorted = [...data]
    .map((d, i) => ({ ...d, originalIndex: i }))
    .sort((a, b) => b.value - a.value)

  const effectiveActive = hoveredLegend !== null ? hoveredLegend : activeIndex

  return (
    <Card className="col-span-1">
      <CardHeader className="pb-2">
        <CardTitle className="text-base font-semibold">
          {ru ? 'Распределение по направлениям' : 'Distribution by direction'}
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          {total.toLocaleString()} {ru ? 'вакансий' : 'vacancies'}, {data.length} {ru ? 'направлений' : 'directions'}
        </p>
      </CardHeader>
      <CardContent>
        <div className="flex flex-col lg:flex-row items-center gap-4">
          <div className="size-[250px] shrink-0">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  {...{ activeIndex: effectiveActive, activeShape: renderActiveShape } as any}
                  data={data}
                  cx="50%"
                  cy="50%"
                  innerRadius={65}
                  outerRadius={88}
                  paddingAngle={2}
                  dataKey="value"
                  onMouseEnter={onPieEnter}
                  animationBegin={0}
                  animationDuration={600}
                  style={{ cursor: 'pointer' }}
                >
                  {data.map((entry, index) => (
                    <Cell
                      key={entry.name}
                      fill={COLORS[index % COLORS.length]}
                      opacity={hoveredLegend !== null && hoveredLegend !== index ? 0.25 : 1}
                      style={{ transition: 'opacity 0.2s' }}
                    />
                  ))}
                </Pie>
              </PieChart>
            </ResponsiveContainer>
          </div>

          <div className="flex-1 w-full space-y-1 max-h-[260px] overflow-y-auto">
            {sorted.map((item) => {
              const pct = total > 0 ? ((item.value / total) * 100) : 0
              const idx = item.originalIndex
              const isActive = effectiveActive === idx
              return (
                <button type="button"
                  key={item.name}
                  className={cn(
                    "w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-md text-left transition-all",
                    isActive ? "bg-accent" : "hover:bg-accent/50"
                  )}
                  onMouseEnter={() => { setHoveredLegend(idx); setActiveIndex(idx) }}
                  onMouseLeave={() => setHoveredLegend(null)}
                >
                  <span
                    className="size-2.5 rounded-sm shrink-0"
                    style={{ backgroundColor: COLORS[idx % COLORS.length] }}
                  />
                  <span className="text-sm truncate flex-1 min-w-0">{item.name}</span>
                  <span className="text-xs tabular-nums text-muted-foreground shrink-0">{item.value}</span>
                  <div className="w-14 h-1.5 bg-muted rounded-full overflow-hidden shrink-0">
                    <div
                      className="h-full rounded-full"
                      style={{
                        width: `${Math.max(4, pct)}%`,
                        backgroundColor: COLORS[idx % COLORS.length],
                        transition: 'background-color 0.3s',
                      }}
                    />
                  </div>
                  <span className="text-xs font-medium tabular-nums w-10 text-right shrink-0">{pct.toFixed(1)}%</span>
                </button>
              )
            })}
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
