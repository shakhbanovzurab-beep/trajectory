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
import { courseLabel } from '@/src/lib/internshipsLabels'
import { useTr } from '@/src/lib/internshipsT'
import PeriodBanner from '@/src/components/internships/PeriodBanner'
import StudentCardItem from '@/src/components/internships/StudentCard'
import CardsSkeleton from '@/src/components/internships/CardsSkeleton'
import RejectReasonDialog from '@/src/components/internships/RejectReasonDialog'
import ApplicationsList from '@/src/components/internships/ApplicationsList'
import EmployerAgreementsList from './_EmployerAgreementsList'

type SortKey = 'match' | 'course' | 'name'

const COURSE_OPTIONS: number[] = [2, 3, 4, 6, 7]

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
  const t = useTr()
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
      .catch((e) => toast.error(e instanceof Error ? e.message : 'Error'))
      .finally(() => alive && dispatch({ type: 'loading', v: false }))
    return () => {
      alive = false
    }
  }, [state.skill, state.course, state.sort])

  async function inviteStudent(student: StudentCard) {
    try {
      await internshipsApi.submitApplication({
        counterparty_id: student.user_id,
        direction: 'company_invite',
      })
      toast.success(t('btn_invited'))
      const updated = await internshipsApi.listStudents({
        skill: state.skill || undefined,
        course: state.course === 'any' ? undefined : Number(state.course),
        sort: state.sort,
      })
      dispatch({ type: 'data', payload: { students: updated } })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error')
    }
  }

  async function accept(id: string) {
    try {
      await internshipsApi.acceptApplication(id)
      toast.success(t('btn_apply_accepted'))
      location.reload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error')
    }
  }

  async function reject(reason: string) {
    if (!state.rejectId) return
    await internshipsApi.rejectApplication(state.rejectId, reason)
    toast.success(t('btn_apply_rejected'))
    location.reload()
  }

  return (
    <div className="p-6 space-y-6 max-w-5xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold">{t('hub_employer_title')}</h1>
        <p className="text-sm text-muted-foreground">{t('hub_employer_sub')}</p>
      </div>
      <PeriodBanner period={state.period} />
      <Tabs defaultValue="students">
        <TabsList>
          <TabsTrigger value="students">{t('tab_students')}</TabsTrigger>
          <TabsTrigger value="applications">{t('tab_applications_employer')}</TabsTrigger>
          <TabsTrigger value="agreements">{t('tab_agreements')}</TabsTrigger>
        </TabsList>
        <TabsContent value="students" className="space-y-3">
          <div className="flex flex-wrap gap-2 items-center">
            <Input
              value={state.skill}
              onChange={(e) => dispatch({ type: 'skill', v: e.target.value })}
              placeholder={t('filter_skill')}
              className="max-w-xs"
            />
            <Select
              value={state.course}
              onValueChange={(v) => dispatch({ type: 'course', v })}
            >
              <SelectTrigger className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="any">{t('filter_any_course')}</SelectItem>
                {COURSE_OPTIONS.map((n) => (
                  <SelectItem key={n} value={String(n)}>
                    {courseLabel(n)}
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
                <SelectItem value="match">{t('sort_match')}</SelectItem>
                <SelectItem value="course">{t('sort_course')}</SelectItem>
                <SelectItem value="name">{t('sort_name')}</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {state.loading && state.students.length === 0 ? (
            <CardsSkeleton />
          ) : state.students.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('empty_students')}</p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {state.students.map((s) => (
                <StudentRow key={s.user_id} card={s} onInvite={inviteStudent} />
              ))}
            </div>
          )}
        </TabsContent>
        <TabsContent value="applications" className="space-y-2">
          <ApplicationsList
            items={state.applications}
            viewerRole="employer"
            onAccept={accept}
            onReject={(id) => dispatch({ type: 'reject', id })}
          />
        </TabsContent>
        <TabsContent value="agreements">
          {state.agreements.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('empty_agreements')}</p>
          ) : (
            <EmployerAgreementsList
              items={state.agreements}
              onChanged={() => location.reload()}
            />
          )}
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

function StudentRow({
  card,
  onInvite,
}: {
  card: StudentCard
  onInvite: (card: StudentCard) => void
}) {
  const t = useTr()
  const status = card.invitation_status
  const isPending = status === 'pending'
  const isAccepted = status === 'accepted'
  const isRejected = status === 'rejected' || status === 'withdrawn' || status === 'auto_rejected'
  const label = isPending
    ? t('btn_invited')
    : isAccepted
    ? t('btn_invite_accepted')
    : isRejected
    ? t('btn_invite_rejected')
    : t('btn_invite')
  const disabled = isPending || isAccepted
  return (
    <div className="space-y-2">
      <StudentCardItem card={card} />
      <Button
        size="sm"
        variant={status ? 'secondary' : 'outline'}
        className="w-full"
        disabled={disabled}
        onClick={() => onInvite(card)}
      >
        {label}
      </Button>
    </div>
  )
}
