import { useEffect, useReducer } from 'react'
import { toast } from 'sonner'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import {
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from '@/src/components/ui/tabs'
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/src/components/ui/select'
import {
  CompanyCard,
  internshipsApi,
  InternshipAgreement,
  InternshipApplication,
  InternshipPeriod,
} from '@/src/lib/internshipsApi'
import PeriodBanner from '@/src/components/internships/PeriodBanner'
import CompanyCardItem from '@/src/components/internships/CompanyCard'
import CardsSkeleton from '@/src/components/internships/CardsSkeleton'
import ApplicationStatusList from './_StudentApplicationsList'
import StudentAgreementsList from './_StudentAgreementsList'

type SortKey = 'match' | 'rating' | 'name'

interface State {
  period: InternshipPeriod | null
  companies: CompanyCard[]
  applications: InternshipApplication[]
  agreements: InternshipAgreement[]
  search: string
  sort: SortKey
  paidOnly: boolean
  loading: boolean
}

type Action =
  | { type: 'data'; payload: Partial<State> }
  | { type: 'search'; v: string }
  | { type: 'sort'; v: SortKey }
  | { type: 'paid'; v: boolean }
  | { type: 'loading'; v: boolean }

const INITIAL: State = {
  period: null,
  companies: [],
  applications: [],
  agreements: [],
  search: '',
  sort: 'match',
  paidOnly: false,
  loading: true,
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'data':
      return { ...state, ...action.payload }
    case 'search':
      return { ...state, search: action.v }
    case 'sort':
      return { ...state, sort: action.v }
    case 'paid':
      return { ...state, paidOnly: action.v }
    case 'loading':
      return { ...state, loading: action.v }
    default:
      return state
  }
}

export default function StudentInternshipsHub() {
  const [state, dispatch] = useReducer(reducer, INITIAL)

  useEffect(() => {
    let alive = true
    Promise.all([
      internshipsApi.getActivePeriod(),
      internshipsApi.listCompanies({ sort: state.sort, paid_only: state.paidOnly }),
      internshipsApi.listMyApplications(),
      internshipsApi.listMyAgreements(),
    ])
      .then(([period, companies, applications, agreements]) => {
        if (!alive) return
        dispatch({
          type: 'data',
          payload: { period, companies, applications, agreements },
        })
      })
      .catch((e) => toast.error(e instanceof Error ? e.message : 'Ошибка загрузки'))
      .finally(() => alive && dispatch({ type: 'loading', v: false }))
    return () => {
      alive = false
    }
  }, [state.sort, state.paidOnly])

  const filtered = state.companies.filter((c) =>
    c.name.toLowerCase().includes(state.search.toLowerCase()),
  )

  return (
    <div className="p-6 space-y-6 max-w-5xl mx-auto">
      <div>
        <h1 className="text-2xl font-bold">Стажировка</h1>
        <p className="text-sm text-muted-foreground">
          Выбирайте компанию и подавайте заявку. Подписание соглашения через НЭП.
        </p>
      </div>
      <PeriodBanner period={state.period} />
      <Tabs defaultValue="companies">
        <TabsList>
          <TabsTrigger value="companies">Компании</TabsTrigger>
          <TabsTrigger value="applications">Мои заявки</TabsTrigger>
          <TabsTrigger value="agreements">Стажировки</TabsTrigger>
        </TabsList>
        <TabsContent value="companies" className="space-y-3">
          <div className="flex flex-wrap gap-2 items-center">
            <Input
              value={state.search}
              onChange={(e) => dispatch({ type: 'search', v: e.target.value })}
              placeholder="Поиск по названию"
              className="max-w-xs"
            />
            <Select
              value={state.sort}
              onValueChange={(v) => dispatch({ type: 'sort', v: v as SortKey })}
            >
              <SelectTrigger className="w-44">
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="match">По релевантности</SelectItem>
                <SelectItem value="rating">По рейтингу</SelectItem>
                <SelectItem value="name">По названию</SelectItem>
              </SelectContent>
            </Select>
            <Button
              size="sm"
              variant={state.paidOnly ? 'default' : 'outline'}
              onClick={() => dispatch({ type: 'paid', v: !state.paidOnly })}
            >
              Только оплачиваемые
            </Button>
          </div>
          {state.loading && filtered.length === 0 ? (
            <CardsSkeleton />
          ) : filtered.length === 0 ? (
            <p className="text-sm text-muted-foreground">Компаний не найдено</p>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {filtered.map((c) => (
                <CompanyCardItem key={c.user_id} card={c} />
              ))}
            </div>
          )}
        </TabsContent>
        <TabsContent value="applications">
          <ApplicationStatusList
            items={state.applications}
            onChanged={() => location.reload()}
          />
        </TabsContent>
        <TabsContent value="agreements">
          <StudentAgreementsList
            items={state.agreements}
            onChanged={() => location.reload()}
          />
        </TabsContent>
      </Tabs>
    </div>
  )
}
