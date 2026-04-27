import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { learnApi, type CourseSummary } from '@/src/lib/learnApi'
import { Card, CardContent } from '@/src/components/ui/card'
import { Badge } from '@/src/components/ui/badge'
import { Skeleton } from '@/src/components/ui/skeleton'
import { BookOpen, Clock, Gauge } from 'lucide-react'

function difficultyLabel(d: string): string {
  if (d === 'beginner') return 'Начальный'
  if (d === 'advanced') return 'Продвинутый'
  return 'Средний'
}

export default function LearnCatalog() {
  const [courses, setCourses] = useState<CourseSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    learnApi.catalog()
      .then(setCourses)
      .catch((e) => setError(e instanceof Error ? e.message : 'Не удалось загрузить каталог'))
      .finally(() => setLoading(false))
  }, [])

  if (loading) {
    return (
      <div className="p-6 space-y-4">
        <Skeleton className="h-10 w-64" />
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 6 }).map((_, i) => <Skeleton key={i} className="h-48" />)}
        </div>
      </div>
    )
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold">Обучение</h1>
          <p className="text-muted-foreground text-sm mt-1">
            Практические курсы по Data Science и машинному обучению.
            Доступ — по Pro-подписке.
          </p>
        </div>
        <Link
          to="/learn/tools"
          className="text-sm text-sky-500 hover:text-sky-400 hover:underline whitespace-nowrap"
        >
          Инструменты →
        </Link>
      </div>
      {error && (
        <div className="p-4 border border-destructive/30 rounded text-destructive">
          {error}
        </div>
      )}
      {courses.length === 0 ? (
        <div className="p-10 rounded border text-center text-muted-foreground">
          Скоро здесь появятся первые курсы.
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {courses.map((c) => (
            <Link key={c.id} to={`/learn/${c.slug}`}>
              <Card className="h-full hover:border-primary transition-colors">
                <CardContent className="p-5 flex flex-col gap-3 h-full">
                  <div className="flex items-center gap-2">
                    {c.is_pro_only && <Badge variant="secondary">Pro</Badge>}
                    <Badge variant="outline">{difficultyLabel(c.difficulty)}</Badge>
                  </div>
                  <h2 className="text-lg font-semibold">{c.title}</h2>
                  {c.subtitle && (
                    <p className="text-sm text-muted-foreground line-clamp-2">{c.subtitle}</p>
                  )}
                  <div className="flex-1" />
                  <div className="flex items-center gap-4 text-xs text-muted-foreground">
                    <span className="flex items-center gap-1">
                      <BookOpen className="w-3 h-3" /> {c.steps_count} шагов
                    </span>
                    <span className="flex items-center gap-1">
                      <Clock className="w-3 h-3" /> {c.duration_hours} ч
                    </span>
                    <span className="flex items-center gap-1">
                      <Gauge className="w-3 h-3" /> {c.modules_count} модулей
                    </span>
                  </div>
                  {c.tags.length > 0 && (
                    <div className="flex flex-wrap gap-1">
                      {c.tags.slice(0, 4).map((t) => (
                        <span
                          key={t}
                          className="text-[10px] px-2 py-0.5 rounded bg-accent text-accent-foreground"
                        >
                          {t}
                        </span>
                      ))}
                    </div>
                  )}
                </CardContent>
              </Card>
            </Link>
          ))}
        </div>
      )}
    </div>
  )
}
