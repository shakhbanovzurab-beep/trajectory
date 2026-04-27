import { useEffect, useReducer } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  ArrowLeft, AlertTriangle, Users, TrendingDown, Timer, BarChart3,
} from 'lucide-react'
import { Button } from '@/src/components/ui/button'
import { learnExtApi, type CourseAnalytics, type PlagiarismFlag } from '@/src/lib/learnApiExt'
import { toast } from 'sonner'

interface State {
  analytics: CourseAnalytics | null
  flags: PlagiarismFlag[]
  loading: boolean
}

type Action =
  | { type: 'loaded'; analytics: CourseAnalytics; flags: PlagiarismFlag[] }
  | { type: 'error' }

const _initial: State = { analytics: null, flags: [], loading: true }

function _reduce(state: State, action: Action): State {
  switch (action.type) {
    case 'loaded': return {
      analytics: action.analytics, flags: action.flags, loading: false,
    }
    case 'error': return { ...state, loading: false }
  }
}

function _percent(v: number): string {
  return `${(v * 100).toFixed(1)}%`
}

interface KpiProps {
  icon: React.ReactNode
  label: string
  value: string | number
}

function Kpi({ icon, label, value }: KpiProps) {
  return (
    <div className="rounded-lg border border-border p-4 space-y-1">
      <div className="flex items-center gap-2 text-xs text-muted-foreground">
        {icon}
        {label}
      </div>
      <div className="text-2xl font-semibold tabular-nums">{value}</div>
    </div>
  )
}

export default function CourseAnalyticsPage() {
  const { slug } = useParams<{ slug: string }>()
  const [state, dispatch] = useReducer(_reduce, _initial)

  useEffect(() => {
    if (!slug) return
    (async () => {
      try {
        const [analytics, flags] = await Promise.all([
          learnExtApi.courseAnalytics(slug),
          learnExtApi.plagiarismForCourse(slug).catch(() => []),
        ])
        dispatch({ type: 'loaded', analytics, flags })
      } catch (e) {
        dispatch({ type: 'error' })
        toast.error(e instanceof Error ? e.message : 'Не удалось загрузить аналитику')
      }
    })()
  }, [slug])

  if (state.loading) {
    return <div className="p-8 text-sm text-muted-foreground">Загрузка…</div>
  }
  const a = state.analytics
  if (!a) {
    return <div className="p-8">Нет данных</div>
  }

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 space-y-8">
      <Button variant="ghost" size="sm" asChild>
        <Link to={`/learn/author/${slug}`}>
          <ArrowLeft className="w-4 h-4 mr-1" /> К редактору
        </Link>
      </Button>

      <header className="space-y-1">
        <h1 className="text-2xl font-semibold">Аналитика потока · {slug}</h1>
        <p className="text-sm text-muted-foreground">
          Воронка прохождения шагов, среднее время, флаги плагиата.
        </p>
      </header>

      <section className="grid grid-cols-1 md:grid-cols-4 gap-3">
        <Kpi
          icon={<Users className="w-3 h-3" />}
          label="Записалось"
          value={a.enrollments_total}
        />
        <Kpi
          icon={<BarChart3 className="w-3 h-3" />}
          label="Завершили"
          value={a.enrollments_completed}
        />
        <Kpi
          icon={<TrendingDown className="w-3 h-3" />}
          label="Completion rate"
          value={_percent(a.completion_rate)}
        />
        <Kpi
          icon={<Timer className="w-3 h-3" />}
          label="Ср. время, дней"
          value={a.avg_time_to_complete_days?.toFixed(1) ?? '—'}
        />
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Воронка прохождения шагов</h2>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm">
            <thead>
              <tr className="border-b border-border text-left text-muted-foreground">
                <th className="py-2 pr-4">Шаг</th>
                <th className="py-2 pr-4">Тип</th>
                <th className="py-2 pr-4 text-right">Начали</th>
                <th className="py-2 pr-4 text-right">Завершили</th>
                <th className="py-2 pr-4 text-right">Попыток</th>
                <th className="py-2 pr-4 text-right">Мин.</th>
              </tr>
            </thead>
            <tbody>
              {a.funnel.map((p) => {
                const rate = p.enrolled ? p.completed / p.enrolled : 0
                return (
                  <tr key={p.step_id} className="border-b border-border">
                    <td className="py-2 pr-4">{p.step_title}</td>
                    <td className="py-2 pr-4 text-muted-foreground">{p.step_type}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">{p.started}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">
                      {p.completed}
                      <span className={
                        'ml-2 text-xs ' + (rate > 0.5 ? 'text-emerald-500' : 'text-rose-500')
                      }>
                        {_percent(rate)}
                      </span>
                    </td>
                    <td className="py-2 pr-4 text-right tabular-nums">{p.avg_attempts}</td>
                    <td className="py-2 pr-4 text-right tabular-nums">
                      {p.avg_minutes?.toFixed(1) ?? '—'}
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>
        </div>
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-amber-500" />
          Подозрения на плагиат ({a.plagiarism_flags})
        </h2>
        {state.flags.length === 0 ? (
          <p className="text-sm text-muted-foreground">Ничего не найдено.</p>
        ) : (
          <ul className="space-y-2">
            {state.flags.map((f) => (
              <li
                key={f.id}
                className="rounded-md border border-border px-3 py-2 flex items-center gap-3"
              >
                <span className="text-sm tabular-nums font-medium">{f.similarity}%</span>
                <span className="text-xs text-muted-foreground">
                  шаг #{f.step_id} · #{f.submission_a_id} ↔ #{f.submission_b_id}
                </span>
                {!f.reviewed && (
                  <span className="ml-auto text-xs text-rose-500">Новое</span>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  )
}
