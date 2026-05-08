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
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog'
import {
  internshipsApi,
  InternshipPeriod,
  PeriodStatus,
} from '@/src/lib/internshipsApi'

interface FormState {
  name: string
  starts_at: string
  ends_at: string
  status: PeriodStatus
}

interface State {
  periods: InternshipPeriod[]
  loading: boolean
  editing: InternshipPeriod | null
  creating: boolean
  form: FormState
}

type Action =
  | { type: 'periods'; v: InternshipPeriod[] }
  | { type: 'loading'; v: boolean }
  | { type: 'startCreate' }
  | { type: 'startEdit'; v: InternshipPeriod }
  | { type: 'closeDialog' }
  | { type: 'form'; v: Partial<FormState> }

const EMPTY_FORM: FormState = {
  name: '',
  starts_at: '',
  ends_at: '',
  status: 'draft',
}

const INITIAL: State = {
  periods: [],
  loading: true,
  editing: null,
  creating: false,
  form: EMPTY_FORM,
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'periods':
      return { ...state, periods: action.v }
    case 'loading':
      return { ...state, loading: action.v }
    case 'startCreate':
      return { ...state, creating: true, editing: null, form: EMPTY_FORM }
    case 'startEdit':
      return {
        ...state,
        creating: true,
        editing: action.v,
        form: {
          name: action.v.name,
          starts_at: action.v.starts_at.slice(0, 16),
          ends_at: action.v.ends_at.slice(0, 16),
          status: action.v.status,
        },
      }
    case 'closeDialog':
      return { ...state, creating: false, editing: null }
    case 'form':
      return { ...state, form: { ...state.form, ...action.v } }
    default:
      return state
  }
}

export default function AdminInternshipPeriods() {
  const [state, dispatch] = useReducer(reducer, INITIAL)

  function load() {
    dispatch({ type: 'loading', v: true })
    internshipsApi.admin
      .listPeriods()
      .then((rows) => dispatch({ type: 'periods', v: rows }))
      .catch((e) => toast.error(e instanceof Error ? e.message : 'Ошибка'))
      .finally(() => dispatch({ type: 'loading', v: false }))
  }

  useEffect(load, [])

  async function save() {
    if (!state.form.name.trim()) {
      toast.error('Укажите название периода')
      return
    }
    if (!state.form.starts_at || !state.form.ends_at) {
      toast.error('Заполните даты начала и окончания')
      return
    }
    const startDate = new Date(state.form.starts_at)
    const endDate = new Date(state.form.ends_at)
    if (Number.isNaN(startDate.getTime()) || Number.isNaN(endDate.getTime())) {
      toast.error('Некорректный формат дат')
      return
    }
    if (endDate <= startDate) {
      toast.error('Дата окончания должна быть позже даты начала')
      return
    }
    try {
      const payload = {
        name: state.form.name.trim(),
        starts_at: startDate.toISOString(),
        ends_at: endDate.toISOString(),
        status: state.form.status,
      }
      if (state.editing) {
        await internshipsApi.admin.updatePeriod(state.editing.id, payload)
        toast.success('Период обновлён')
      } else {
        await internshipsApi.admin.createPeriod(payload)
        toast.success('Период создан')
      }
      dispatch({ type: 'closeDialog' })
      load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка')
    }
  }

  const canSave =
    state.form.name.trim().length > 0 &&
    state.form.starts_at !== '' &&
    state.form.ends_at !== ''

  async function remove(id: string) {
    if (!confirm('Удалить период? Все связанные заявки и соглашения будут удалены.'))
      return
    try {
      await internshipsApi.admin.deletePeriod(id)
      toast.success('Период удалён')
      load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка')
    }
  }

  return (
    <div className="p-6 max-w-4xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold">Периоды стажировок</h1>
          <p className="text-sm text-muted-foreground">
            Управление общими сроками потоков стажировок.
          </p>
        </div>
        <Button onClick={() => dispatch({ type: 'startCreate' })}>Новый период</Button>
      </div>
      {state.loading && state.periods.length === 0 ? (
        <ul className="space-y-2">
          {['s1', 's2', 's3'].map((id) => (
            <li key={id} className="rounded-lg border p-3 space-y-2">
              <div className="h-4 w-1/3 rounded bg-muted animate-pulse" />
              <div className="h-3 w-1/2 rounded bg-muted animate-pulse" />
            </li>
          ))}
        </ul>
      ) : state.periods.length === 0 ? (
        <p className="text-sm text-muted-foreground">Периодов ещё нет</p>
      ) : (
        <ul className="space-y-2">
          {state.periods.map((p) => (
            <li
              key={p.id}
              className="rounded-lg border p-3 flex flex-wrap items-center justify-between gap-3"
            >
              <div>
                <p className="text-sm font-semibold">{p.name}</p>
                <p className="text-xs text-muted-foreground">
                  {new Date(p.starts_at).toLocaleDateString('ru')} —{' '}
                  {new Date(p.ends_at).toLocaleDateString('ru')} · {p.status}
                </p>
              </div>
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() => dispatch({ type: 'startEdit', v: p })}
                >
                  Редактировать
                </Button>
                <Button
                  size="sm"
                  variant="ghost"
                  className="text-destructive"
                  onClick={() => remove(p.id)}
                >
                  Удалить
                </Button>
              </div>
            </li>
          ))}
        </ul>
      )}
      <Dialog
        open={state.creating}
        onOpenChange={(v) => !v && dispatch({ type: 'closeDialog' })}
      >
        <DialogContent>
          <DialogHeader>
            <DialogTitle>{state.editing ? 'Редактирование' : 'Новый период'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-3">
            <Input
              value={state.form.name}
              onChange={(e) => dispatch({ type: 'form', v: { name: e.target.value } })}
              placeholder="Название (например, «Зимний поток 2026»)"
            />
            <div className="grid grid-cols-2 gap-2">
              <div>
                <p className="text-xs text-muted-foreground mb-1">Старт</p>
                <Input
                  type="datetime-local"
                  value={state.form.starts_at}
                  onChange={(e) =>
                    dispatch({ type: 'form', v: { starts_at: e.target.value } })
                  }
                />
              </div>
              <div>
                <p className="text-xs text-muted-foreground mb-1">Окончание</p>
                <Input
                  type="datetime-local"
                  value={state.form.ends_at}
                  onChange={(e) =>
                    dispatch({ type: 'form', v: { ends_at: e.target.value } })
                  }
                />
              </div>
            </div>
            <Select
              value={state.form.status}
              onValueChange={(v) =>
                dispatch({ type: 'form', v: { status: v as PeriodStatus } })
              }
            >
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="draft">Черновик</SelectItem>
                <SelectItem value="active">Активный</SelectItem>
                <SelectItem value="closed">Закрыт</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => dispatch({ type: 'closeDialog' })}>
              Отмена
            </Button>
            <Button onClick={save} disabled={!canSave}>
              Сохранить
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
