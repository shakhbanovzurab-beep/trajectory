import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Button } from '@/src/components/ui/button'
import { Plus } from 'lucide-react'
import { sideJobApi, SideJob } from '@/src/lib/sideJobApi'

const STATUS_LABELS: Record<string, string> = {
  DRAFT: 'Черновик',
  PUBLISHED: 'Опубликована',
  ASSIGNED: 'Назначена',
  IN_PROGRESS: 'В работе',
  IN_REVIEW: 'На проверке',
  ON_HOLD: 'Пауза',
  ACCEPTED: 'Принята',
  CLOSED: 'Завершена',
  CANCELLED: 'Отменена',
  DECLINED: 'Отклонена',
  DISPUTED: 'Спор',
  ESCALATED: 'Эскалация',
}

const STATUS_COLOR: Record<string, string> = {
  DRAFT: 'text-muted-foreground',
  PUBLISHED: 'text-blue-600',
  ASSIGNED: 'text-yellow-600',
  IN_PROGRESS: 'text-primary',
  ACCEPTED: 'text-green-600',
  CLOSED: 'text-green-700',
  CANCELLED: 'text-destructive',
}

export default function EmployerSideJobs() {
  const [jobs, setJobs] = useState<SideJob[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    sideJobApi.list('employer').then(setJobs).finally(() => setLoading(false))
  }, [])

  if (loading) return <p className="p-6 text-sm text-muted-foreground">Загрузка…</p>

  return (
    <div className="max-w-2xl mx-auto p-6 space-y-4">
      <div className="flex items-center justify-between">
        <h1 className="text-xl font-bold">Мои подработки</h1>
        <Link to="/employer/side-jobs/new">
          <Button size="sm"><Plus className="w-4 h-4 mr-1" />Создать</Button>
        </Link>
      </div>

      {!jobs.length && (
        <p className="text-sm text-muted-foreground">Подработок пока нет.</p>
      )}

      <div className="space-y-3">
        {jobs.map(job => (
          <Link key={job.id} to={`/employer/side-jobs/${job.id}`} className="block">
            <div className="border rounded-lg p-4 hover:border-primary/40 transition-colors space-y-1">
              <div className="flex items-start justify-between gap-2">
                <p className="font-medium text-sm">{job.title}</p>
                <span className={`text-xs font-medium ${STATUS_COLOR[job.status] ?? 'text-muted-foreground'}`}>
                  {STATUS_LABELS[job.status] ?? job.status}
                </span>
              </div>
              {job.deadline && (
                <p className="text-xs text-muted-foreground">
                  Дедлайн: {new Date(job.deadline).toLocaleDateString('ru')}
                </p>
              )}
            </div>
          </Link>
        ))}
      </div>
    </div>
  )
}
