import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { sideJobApi, SideJob } from '@/src/lib/sideJobApi'

const STATUS_LABELS: Record<string, string> = {
  PUBLISHED: 'Приглашение',
  ASSIGNED: 'Назначена',
  IN_PROGRESS: 'В работе',
  IN_REVIEW: 'На проверке',
  ON_HOLD: 'Пауза',
  ACCEPTED: 'Принята',
  CLOSED: 'Завершена',
  CANCELLED: 'Отменена',
}

export default function StudentSideJobs() {
  const [jobs, setJobs] = useState<SideJob[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    sideJobApi.list('student').then(setJobs).finally(() => setLoading(false))
  }, [])

  if (loading) return <p className="p-6 text-sm text-muted-foreground">Загрузка…</p>

  return (
    <div className="max-w-2xl mx-auto p-6 space-y-4">
      <h1 className="text-xl font-bold">Мои подработки</h1>

      {!jobs.length && (
        <p className="text-sm text-muted-foreground">Подработок пока нет.</p>
      )}

      <div className="space-y-3">
        {jobs.map(job => (
          <Link key={job.id} to={`/side-jobs/${job.id}`} className="block">
            <div className="border rounded-lg p-4 hover:border-primary/40 transition-colors space-y-1">
              <div className="flex items-start justify-between gap-2">
                <p className="font-medium text-sm">{job.title}</p>
                <span className="text-xs text-muted-foreground">
                  {STATUS_LABELS[job.status] ?? job.status}
                </span>
              </div>
              <p className="text-xs text-muted-foreground line-clamp-2">{job.description}</p>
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
