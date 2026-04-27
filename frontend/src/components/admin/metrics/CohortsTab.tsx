import { useQuery } from '@tanstack/react-query'
import { adminApi } from '@/src/lib/adminApi'
import CohortHeatmap from './CohortHeatmap'

interface Props { weeks: number }

export default function CohortsTab({ weeks }: Props) {
  const { data, isLoading } = useQuery({
    queryKey: ['admin-cohorts', weeks],
    queryFn: () => adminApi.getCohorts(weeks),
  })

  if (isLoading) return <div className="py-8 text-center text-muted-foreground text-sm">Загрузка...</div>
  if (!data?.cohorts.length) {
    return <div className="py-8 text-center text-muted-foreground text-sm">Недостаточно данных для когортного анализа</div>
  }

  return (
    <div className="space-y-4">
      <div>
        <h3 className="font-semibold text-sm">Когортный анализ (Retention %)</h3>
        <p className="text-xs text-muted-foreground mt-0.5">
          Нед. 0 = неделя регистрации, Нед. 1 = следующая неделя и т.д. (8 недель)
        </p>
      </div>
      <CohortHeatmap data={data} />
    </div>
  )
}
