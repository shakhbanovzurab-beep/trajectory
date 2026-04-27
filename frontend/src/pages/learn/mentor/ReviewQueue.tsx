import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { learnApi, type SubmissionView } from '@/src/lib/learnApi'
import { Card, CardContent } from '@/src/components/ui/card'
import { Badge } from '@/src/components/ui/badge'
import { Skeleton } from '@/src/components/ui/skeleton'
import { Clock } from 'lucide-react'

function slaColor(deadline: string | null): string {
  if (!deadline) return 'text-muted-foreground'
  const hoursLeft = (new Date(deadline).getTime() - Date.now()) / 1000 / 3600
  if (hoursLeft < 0) return 'text-red-600 font-semibold'
  if (hoursLeft < 12) return 'text-orange-500'
  return 'text-muted-foreground'
}

function formatSLA(deadline: string | null): string {
  if (!deadline) return '—'
  const hoursLeft = Math.round(
    (new Date(deadline).getTime() - Date.now()) / 1000 / 3600,
  )
  if (hoursLeft < 0) return `просрочено на ${-hoursLeft} ч`
  return `осталось ${hoursLeft} ч`
}

export default function MentorReviewQueue() {
  const [queue, setQueue] = useState<SubmissionView[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    learnApi.mentorQueue()
      .then(setQueue)
      .catch((e) => setError(e instanceof Error ? e.message : 'Нет доступа'))
      .finally(() => setLoading(false))
  }, [])

  if (loading) {
    return <div className="p-6 space-y-4"><Skeleton className="h-10 w-64" /><Skeleton className="h-40" /></div>
  }

  return (
    <div className="p-6 space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Очередь ревью</h1>
        <p className="text-muted-foreground text-sm mt-1">
          Работы студентов, ожидающие проверки. Сверху — самые старые.
        </p>
      </div>
      {error && (
        <div className="p-4 border border-destructive/30 rounded text-destructive">{error}</div>
      )}
      {queue.length === 0 ? (
        <Card><CardContent className="p-8 text-center text-muted-foreground">
          Очередь пуста — все работы проверены.
        </CardContent></Card>
      ) : (
        <div className="space-y-3">
          {queue.map((sub) => (
            <Link key={sub.id} to={`/learn/mentor/submissions/${sub.id}`}>
              <Card className="hover:border-primary transition-colors">
                <CardContent className="p-4 flex items-center justify-between">
                  <div className="flex-1 min-w-0">
                    <p className="font-medium truncate">{sub.step_title}</p>
                    <p className="text-sm text-muted-foreground truncate">
                      {sub.user_name ?? sub.user_id}
                    </p>
                  </div>
                  <div className="flex items-center gap-3">
                    <Badge variant="outline">{sub.status}</Badge>
                    <div className={`flex items-center gap-1 text-xs ${slaColor(sub.sla_deadline)}`}>
                      <Clock className="w-3 h-3" />
                      {formatSLA(sub.sla_deadline)}
                    </div>
                  </div>
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
