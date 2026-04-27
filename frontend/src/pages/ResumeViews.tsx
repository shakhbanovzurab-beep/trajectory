import { useQuery } from '@tanstack/react-query'
import { api } from '@/src/lib/api'
import { useAppStore } from '@/src/lib/store'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Skeleton } from '@/src/components/ui/skeleton'
import { Badge } from '@/src/components/ui/badge'
import { Eye, Building2 } from 'lucide-react'
import { format } from 'date-fns'
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from '@/src/lib/charts'

export default function ResumeViews() {
  const { language } = useAppStore()
  const ru = language === 'ru'

  const { data, isLoading } = useQuery({
    queryKey: ['resume-views'],
    queryFn: () => api.getResumeViews(30),
    staleTime: 2 * 60 * 1000,
  })

  if (isLoading) {
    return (
      <div className="space-y-4">
        <Skeleton className="h-8 w-48" />
        <Skeleton className="h-[250px]" />
        <Skeleton className="h-[300px]" />
      </div>
    )
  }

  if (!data) return null

  const { total, chart, views } = data

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <CardTitle className="flex items-center gap-2">
              <Eye className="w-5 h-5" />
              {ru ? 'Просмотры резюме' : 'Resume Views'}
            </CardTitle>
            <Badge variant="secondary" className="text-lg px-3 py-1">
              {total} {ru ? 'за все время' : 'total'}
            </Badge>
          </div>
        </CardHeader>
        <CardContent>
          {chart.length > 0 ? (
            <div className="h-[220px] w-full">
              <ResponsiveContainer width="100%" height="100%">
                <AreaChart data={chart} margin={{ top: 10, right: 10, bottom: 0, left: 0 }}>
                  <defs>
                    <linearGradient id="viewsGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.3} />
                      <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" />
                  <XAxis
                    dataKey="date"
                    tickFormatter={(v) => format(new Date(v), 'dd.MM')}
                    tick={{ fontSize: 11 }}
                  />
                  <YAxis allowDecimals={false} />
                  <Tooltip
                    labelFormatter={(v) => format(new Date(v as string), 'dd.MM.yyyy')}
                    formatter={(v: number) => [v, ru ? 'Просмотров' : 'Views']}
                  />
                  <Area
                    type="monotone"
                    dataKey="count"
                    stroke="#3b82f6"
                    strokeWidth={2}
                    fill="url(#viewsGrad)"
                  />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          ) : (
            <p className="text-muted-foreground text-center py-8">
              {ru ? 'Пока нет просмотров' : 'No views yet'}
            </p>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{ru ? 'Кто смотрел ваше резюме' : 'Who viewed your resume'}</CardTitle>
        </CardHeader>
        <CardContent>
          {views.length === 0 ? (
            <p className="text-muted-foreground text-center py-8">
              {ru ? 'Пока никто не просматривал ваше резюме' : 'No one has viewed your resume yet'}
            </p>
          ) : (
            <div className="space-y-1">
              {views.map((view) => (
                <ResumeViewRow
                  key={`${view.company}-${view.viewed_at}`}
                  company={view.company}
                  viewedAt={view.viewed_at}
                  ru={ru}
                />
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function ResumeViewRow({ company, viewedAt, ru }: { company: string; viewedAt: string; ru: boolean }) {
  const dt = new Date(viewedAt)
  const dateStr = format(dt, 'dd.MM.yyyy')
  const timeStr = format(dt, 'HH:mm')

  return (
    <div className="flex items-center justify-between py-3 border-b last:border-0">
      <div className="flex items-center gap-3">
        <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center">
          <Building2 className="w-4 h-4 text-muted-foreground" />
        </div>
        <span className="font-medium">{company}</span>
      </div>
      <div className="text-sm text-muted-foreground text-right">
        <div>{dateStr}</div>
        <div>{timeStr}</div>
      </div>
    </div>
  )
}
