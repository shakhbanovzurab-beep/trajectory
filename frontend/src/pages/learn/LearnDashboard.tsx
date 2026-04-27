import { useEffect, useReducer } from 'react'
import { Link } from 'react-router-dom'
import {
  learnApi, type EnrollmentSummary, type LearnStats, type LearnCertificate,
} from '@/src/lib/learnApi'
import { Card, CardContent } from '@/src/components/ui/card'
import { Progress } from '@/src/components/ui/progress'
import { Skeleton } from '@/src/components/ui/skeleton'
import { Button } from '@/src/components/ui/button'
import { Flame, Award, GraduationCap } from 'lucide-react'

interface DashboardState {
  enrollments: EnrollmentSummary[]
  stats: LearnStats | null
  certs: LearnCertificate[]
  loading: boolean
}

type Action =
  | { type: 'loaded'; payload: Omit<DashboardState, 'loading'> }
  | { type: 'error' }

const _initial: DashboardState = {
  enrollments: [], stats: null, certs: [], loading: true,
}

function _reduce(state: DashboardState, action: Action): DashboardState {
  if (action.type === 'loaded') return { ...action.payload, loading: false }
  return { ...state, loading: false }
}

export default function LearnDashboard() {
  const [{ enrollments, stats, certs, loading }, dispatch] =
    useReducer(_reduce, _initial)

  useEffect(() => {
    Promise.all([
      learnApi.myEnrollments(), learnApi.myStats(), learnApi.myCertificates(),
    ])
      .then(([e, s, c]) =>
        dispatch({ type: 'loaded', payload: { enrollments: e, stats: s, certs: c } }),
      )
      .catch(() => dispatch({ type: 'error' }))
  }, [])

  if (loading) {
    return (
      <div className="p-6 space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-24" />
      </div>
    )
  }

  return (
    <div className="p-6 space-y-8">
      <div>
        <h1 className="text-2xl font-bold">Моё обучение</h1>
      </div>
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Card>
          <CardContent className="p-5 flex items-center gap-4">
            <div className="rounded-full bg-yellow-500/20 p-3">
              <Award className="w-5 h-5 text-yellow-500" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">XP</p>
              <p className="text-2xl font-bold">{stats?.total_xp ?? 0}</p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5 flex items-center gap-4">
            <div className="rounded-full bg-orange-500/20 p-3">
              <Flame className="w-5 h-5 text-orange-500" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Streak</p>
              <p className="text-2xl font-bold">
                {stats?.current_streak_days ?? 0} дн.
              </p>
            </div>
          </CardContent>
        </Card>
        <Card>
          <CardContent className="p-5 flex items-center gap-4">
            <div className="rounded-full bg-green-500/20 p-3">
              <GraduationCap className="w-5 h-5 text-green-500" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground">Сертификаты</p>
              <p className="text-2xl font-bold">{certs.length}</p>
            </div>
          </CardContent>
        </Card>
      </div>

      <section>
        <h2 className="text-lg font-semibold mb-3">Активные курсы</h2>
        {enrollments.length === 0 ? (
          <Card>
            <CardContent className="p-8 text-center space-y-4">
              <p className="text-muted-foreground">Вы ещё не записались ни на один курс.</p>
              <Link to="/learn">
                <Button>В каталог курсов</Button>
              </Link>
            </CardContent>
          </Card>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {enrollments.map((e) => (
              <Link key={e.id} to={`/learn/${e.course_slug}`}>
                <Card className="hover:border-primary transition-colors">
                  <CardContent className="p-5 space-y-3">
                    <div className="flex items-center justify-between">
                      <h3 className="font-semibold">{e.course_title}</h3>
                      <span className="text-xs text-muted-foreground">
                        {e.completed_steps}/{e.total_steps}
                      </span>
                    </div>
                    <Progress value={e.percent_complete} />
                    <p className="text-xs text-muted-foreground">
                      {e.status === 'completed' ? 'Курс завершён ✓' :
                        `${e.percent_complete}% пройдено`}
                    </p>
                  </CardContent>
                </Card>
              </Link>
            ))}
          </div>
        )}
      </section>

      {certs.length > 0 && (
        <section>
          <h2 className="text-lg font-semibold mb-3">Сертификаты</h2>
          <div className="space-y-2">
            {certs.map((c) => (
              <Card key={c.id}>
                <CardContent className="p-4 flex items-center justify-between">
                  <div>
                    <p className="font-medium">{c.course_title}</p>
                    <p className="text-xs text-muted-foreground">
                      Выдан {new Date(c.issued_at).toLocaleDateString('ru')} ·
                      Код: <span className="font-mono">{c.certificate_code}</span>
                    </p>
                  </div>
                  <Link to={c.verify_url}>
                    <Button variant="outline" size="sm">Открыть</Button>
                  </Link>
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      )}
    </div>
  )
}
