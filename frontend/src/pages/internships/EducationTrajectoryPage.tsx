import { useEffect, useState } from 'react'
import { toast } from 'sonner'
import { internshipsApi, EducationTrajectory } from '@/src/lib/internshipsApi'
import TrajectoryView from '@/src/components/internships/TrajectoryView'

export default function EducationTrajectoryPage() {
  const [trajectories, setTrajectories] = useState<EducationTrajectory[]>([])
  const [active, setActive] = useState<EducationTrajectory | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    let alive = true
    internshipsApi
      .listTrajectories()
      .then((rows) => {
        if (!alive) return
        setTrajectories(rows)
        setActive(rows[0] || null)
      })
      .catch((e) => toast.error(e instanceof Error ? e.message : 'Ошибка'))
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [])

  if (loading && trajectories.length === 0) {
    return (
      <div className="p-6 max-w-3xl mx-auto space-y-4">
        <div className="h-8 w-1/2 rounded bg-muted animate-pulse" />
        <div className="h-32 rounded-lg border bg-muted/30 animate-pulse" />
      </div>
    )
  }

  if (trajectories.length === 0) {
    return (
      <div className="p-6 max-w-3xl mx-auto">
        <h1 className="text-2xl font-bold mb-2">Моя траектория</h1>
        <p className="text-sm text-muted-foreground">
          Траектория формируется после завершения стажировки и получения характеристики
          от компании. Загляните позже.
        </p>
      </div>
    )
  }

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
      <div>
        <h1 className="text-2xl font-bold">Моя траектория</h1>
        <p className="text-sm text-muted-foreground">
          Индивидуальные рекомендации по навыкам и карьере на основе стажировки.
        </p>
      </div>
      {trajectories.length > 1 && (
        <div className="flex flex-wrap gap-2">
          {trajectories.map((t) => (
            <button type="button"
              key={t.id}
              onClick={() => setActive(t)}
              className={`text-xs px-3 py-1 rounded-full border ${
                active?.id === t.id ? 'bg-primary text-primary-foreground' : ''
              }`}
            >
              {new Date(t.generated_at).toLocaleDateString('ru')}
            </button>
          ))}
        </div>
      )}
      {active && <TrajectoryView trajectory={active} />}
    </div>
  )
}
