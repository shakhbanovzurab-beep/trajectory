import { useEffect, useReducer } from 'react'
import { toast } from 'sonner'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/src/components/ui/select'
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/src/components/ui/tabs'
import {
  internshipsApi,
  InternshipAgreement,
  InternshipApplication,
  InternshipPeriod,
  StudentCard,
} from '@/src/lib/internshipsApi'
import PeriodBanner from '@/src/components/internships/PeriodBanner'
import StudentCardItem from '@/src/components/internships/StudentCard'
import CardsSkeleton from '@/src/components/internships/CardsSkeleton'
import RejectReasonDialog from '@/src/components/internships/RejectReasonDialog'
import EmployerAgreementsList from './_EmployerAgreementsList'

type SortKey = 'match' | 'course' | 'name'

interface State {
  period: InternshipPeriod | null
  students: StudentCard[]
  applications: InternshipApplication[]
  agreements: InternshipAgreement[]
  skill: string
  course: string
  sort: SortKey
  rejectId: string | null
  loading: boolean
}

type Action =
  | { type: 'data'; payload: Partial<State> }
  | { type: 'skill'; v: string }
  | { type: 'course'; v: string }
  | { type: 'sort'; v: SortKey }
  | { type: 'reject'; id: string | null }
  | { type: 'loading'; v: boolean }

const INITIAL: State = {
  period: null,
  students: [],
  applications: [],
  agreements: [],
  skill: '',
  course: 'any',
  sort: 'match',
  rejectId: null,
  loading: true,
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'data':
      return { ...state, ...action.payload }
    case 'skill':
      return { ...state, skill: action.v }
    case 'course':
      return { ...state, course: action.v }
    case 'sort':
      return { ...state, sort: action.v }
    case 'reject':
      return { ...state, rejectId: action.id }
    case 'loading':
      return { ...state, loading: action.v }
    default:
      return state
  }
}

export default function EmployerInternshipsHub() {
  const [state, dispatch] = useReducer(reducer, INITIAL)

  useEffect(() => {
    let alive = true
    Promise.all([
      internshipsApi.getActivePeriod(),
      internshipsApi.listStudents({
        skill: state.skill || undefined,
        course: state.course === 'any' ? undefined : Number(state.course),
        sort: state.sort,
      }),
      internshipsApi.listMyApplications(),
      internshipsApi.listMyAgreements(),
    ])
      .then(([period, students, applications, agreements]) => {
        if (!alive) return
        dispatch({
          type: 'data',
          payload: { period, students, applications, agreements },
        })
      })
      .catch((e) => toast.error(e instanceof Error ? e.message : 'Ошибка загрузки'))
      .finally(() => alive && dispatch({ type: 'loading', v: false }))
    return () => {
      alive = false
    }
  }, [state.skill, state.course, state.sort])

  async function inviteStudent(studentId: string) {
    try {
      await internshipsApi.submitApplication({
        counterparty_id: studentId,
        direction: 'company_invite',
      })
      toast.success('Приглашение отправлено')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка')
    }
  }

  async function accept(id: string) {
    try {
      await internshipsApi.acceptApplication(id)
      toast.success('Заявка принята — подпишите соглашение')
      location.reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка')
    }
  }

  async function reject(reason: string) {
    if (!state.rejectId) return
    await internshipsApi.rejectApplication(state.rejectId, reason)
    toast.success('Заявка отклонена')
    location.reload()
  }

  return (
    <div className="p-6 space-y-6 max-w-5xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold">Стажёры</h1>
        <p className="text-sm text-muted-foreground">
          Принимайте заявки и приглашайте кандидатов. Соглашение фиксируется НЭП.
        </p>
      </div>
      <PeriodBanner period={state.period} />
      <Tabs defaultValue="students">
        <TabsList>
          <TabsTrigger value="students">Студенты</TabsTrigger>
          <TabsTrigger value="applications">Заявки</TabsTrigger>
          <TabsTrigger value="agreements">Стажировки</TabsTrigger>
        </TabsList>
        <TabsContent value="students" className="space-y-3">
          <div className="flex flex-wrap gap-2 items-center">
            <Input
              value={state.skill}
              onChange={(e) => dispatch({ type: 'skill', v: e.target.value })}
              placeholder="Навык (например, Revit)"
              className="max-w-xs"
            />
            <Select
              value={state.course}
              onValueChange={(v) => dispatch({ type: 'course', v })}
            >
              <SelectTrigger className="w-32">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="any">Любой курс</SelectItem>
                {[1, 2, 3, 4, 5, 6].map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {n} курс
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            <Select
              value={state.sort}
              onValueChange={(v) => dispatch({ type: 'sort', v: v as SortKey })}
            >
              <SelectTrigger className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="match">По релевантности</SelectItem>
                <SelectItem value="course">По курсу</SelectItem>
                <SelectItem value="name">По имени</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {state.loading && state.students.length === 0 ? (
            <CardsSkeleton />
          ) : state.students.length === 0 ? (
            <p className="text-sm text-muted-foreground">Студентов не найдено</p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {state.students.map((s) => (
                <div key={s.user_id} className="space-y-2">
                  <StudentCardItem card={s} />
                  <Button
                    size="sm"
                    variant="outline"
                    className="w-full"
                    onClick={() => inviteStudent(s.user_id)}
                  >
                    Пригласить на стажировку
                  </Button>
                </div>
              ))}
            </div>
          )}
        </TabsContent>
        <TabsContent value="applications" className="space-y-2">
          {state.applications.length === 0 ? (
            <p className="text-sm text-muted-foreground">Заявок нет</p>
          ) : (
            <ul className="space-y-2">
              {state.applications.map((a) => (
                <li
                  key={a.id}
                  className="rounded-lg border p-3 flex flex-wrap items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-medium">
                      {a.direction === 'student_apply'
                        ? 'Заявка студента'
                        : 'Приглашение'}{' '}
                      · {a.status}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {new Date(a.applied_at).toLocaleDateString('ru')}
                    </p>
                    {a.cover_note && (
                      <p className="text-xs text-muted-foreground mt-1">
                        «{a.cover_note}»
                      </p>
                    )}
                  </div>
                  {a.status === 'pending' && a.direction === 'student_apply' && (
                    <div className="flex gap-2">
                      <Button size="sm" onClick={() => accept(a.id)}>
                        Принять
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        onClick={() => dispatch({ type: 'reject', id: a.id })}
                      >
                        Отклонить
                      </Button>
                    </div>
                  )}
                </li>
              ))}
            </ul>
          )}
        </TabsContent>
        <TabsContent value="agreements">
          <EmployerAgreementsList
            items={state.agreements}
            onChanged={() => location.reload()}
          />
        </TabsContent>
      </Tabs>
      <RejectReasonDialog
        open={!!state.rejectId}
        onClose={() => dispatch({ type: 'reject', id: null })}
        onSubmit={reject}
      />
    </div>
  )
}
