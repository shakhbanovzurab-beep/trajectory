import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer, LabelList } from '@/src/lib/charts'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { useAppStore } from '@/src/lib/store'

function CustomTooltip({ active, payload, label, language }: any) {
  if (!active || !payload?.length) return null
  const ru = language === 'ru'
  return (
    <div className="bg-card border border-border rounded-lg px-3 py-2 shadow-md">
      <p className="text-sm font-medium">{label} ₽</p>
      <p className="text-sm text-muted-foreground">{payload[0].value} {ru ? 'вакансий' : 'vacancies'}</p>
    </div>
  )
}

export default function SalaryHistogram({ data }: { data: { range: string; count: number }[] }) {
  const { language } = useAppStore()
  const ru = language === 'ru'

  const total = data.reduce((s, d) => s + d.count, 0)

  return (
    <Card className="col-span-1">
      <CardHeader className="pb-2">
        <CardTitle className="text-base font-semibold">
          {ru ? 'Распределение зарплат' : 'Salary distribution'}
        </CardTitle>
        <p className="text-xs text-muted-foreground">
          {total} {ru ? 'вакансий с указанной зарплатой' : 'vacancies with salary specified'}
        </p>
      </CardHeader>
      <CardContent className="pt-4">
        <div className="h-[300px] w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={data} barCategoryGap="20%" margin={{ top: 20, right: 10, left: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
              <XAxis
                dataKey="range"
                tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                axisLine={false}
                tickLine={false}
              />
              <YAxis
                tick={{ fontSize: 12, fill: 'hsl(var(--muted-foreground))' }}
                axisLine={false}
                tickLine={false}
                label={{ value: ru ? 'вакансий' : 'vacancies', angle: -90, position: 'insideLeft', style: { fontSize: 11, fill: 'hsl(var(--muted-foreground))' } }}
              />
              <Tooltip content={<CustomTooltip language={language} />} cursor={{ fill: 'hsl(var(--muted)/0.3)', radius: 4 }} />
              <Bar dataKey="count" fill="#8b5cf6" radius={[6, 6, 0, 0]} maxBarSize={60}>
                <LabelList dataKey="count" position="top" style={{ fontSize: 12, fill: 'hsl(var(--foreground))' }} />
              </Bar>
            </BarChart>
          </ResponsiveContainer>
        </div>
      </CardContent>
    </Card>
  )
}
