import { useReducer, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ArrowLeft, Check } from 'lucide-react'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { Textarea } from '@/src/components/ui/textarea'
import { toast } from 'sonner'
import {
  sideJobApi,
  PaymentRule,
  SelectionMode,
  SideJobMode,
  SideJobTemplate,
  AssignmentKind,
} from '@/src/lib/sideJobApi'
import StudentPicker, { StudentHit } from '@/src/components/side-jobs/StudentPicker'
import TemplateBadge from '@/src/components/side-jobs/TemplateBadge'
import { TEMPLATES } from '@/src/components/side-jobs/TemplateBadge.meta'
import { safeRedirect } from '@/src/lib/utils'

interface Form {
  template: SideJobTemplate
  title: string
  description: string
  total_budget: string
  currency: string
  note: string
  deadline: string
  mode: SideJobMode
  assignment_kind: AssignmentKind
  selection_mode: SelectionMode
  payment_rule: PaymentRule
  winner_count: number
  student: StudentHit | null
  late_fee_pct_per_day: number
  late_fee_cap_pct: number
}

type Action =
  | { type: 'set'; field: keyof Form; value: Form[keyof Form] }
  | { type: 'student'; student: StudentHit | null }
  | { type: 'mode'; mode: SideJobMode }

const INITIAL: Form = {
  template: 'general',
  title: '',
  description: '',
  total_budget: '',
  currency: 'RUB',
  note: '',
  deadline: '',
  mode: 'named',
  assignment_kind: 'individual',
  selection_mode: 'first_come',
  payment_rule: 'single_winner',
  winner_count: 1,
  student: null,
  late_fee_pct_per_day: 5,
  late_fee_cap_pct: 30,
}

function reducer(s: Form, a: Action): Form {
  if (a.type === 'student') return { ...s, student: a.student }
  if (a.type === 'mode') {
    const broadcastDefaults = a.mode === 'broadcast'
      ? { selection_mode: 'contest' as SelectionMode, payment_rule: 'single_winner' as PaymentRule }
      : {}
    return { ...s, mode: a.mode, student: a.mode === 'named' ? s.student : null, ...broadcastDefaults }
  }
  return { ...s, [a.field]: a.value }
}

const TEMPLATE_KEYS: SideJobTemplate[] = ['drawing', 'calculation', 'fieldwork', 'photo_report', 'general']

const STEPS = [
  { n: 1, title: 'Тип задачи', hint: 'Шаблон задаёт формат сдачи и правила проверки.' },
  { n: 2, title: 'Описание', hint: 'Что нужно сделать, сроки и бюджет.' },
  { n: 3, title: 'Адресация', hint: 'Кому отправить задачу.' },
  { n: 4, title: 'Подтверждение', hint: 'Финальная сверка перед публикацией.' },
] as const

interface StepProps {
  form: Form
  dispatch: React.Dispatch<Action>
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium text-foreground">{label}</span>
      {children}
      {hint && <span className="block text-[11px] text-muted-foreground">{hint}</span>}
    </label>
  )
}

interface ChoiceProps {
  active: boolean
  onClick: () => void
  children: React.ReactNode
}

function Choice({ active, onClick, children }: ChoiceProps) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex-1 min-w-fit px-3 h-9 rounded-xl text-sm font-medium transition-colors ${
        active
          ? 'bg-foreground text-background'
          : 'bg-muted/50 text-foreground/70 hover:bg-muted/80 hover:text-foreground'
      }`}
    >
      {children}
    </button>
  )
}

function StepTemplate({ form, dispatch }: StepProps) {
  return (
    <div className="grid gap-2 sm:grid-cols-2">
      {TEMPLATE_KEYS.map(t => {
        const active = form.template === t
        return (
          <button
            key={t}
            type="button"
            onClick={() => dispatch({ type: 'set', field: 'template', value: t })}
            className={`rounded-2xl p-3.5 text-left transition-all ${
              active
                ? 'bg-foreground/5 ring-1 ring-foreground/20'
                : 'bg-muted/30 hover:bg-muted/60'
            }`}
          >
            <TemplateBadge template={t} variant="card" />
          </button>
        )
      })}
    </div>
  )
}

function StepDescription({ form, dispatch }: StepProps) {
  return (
    <div className="space-y-4">
      <Field label="Название">
        <Input
          value={form.title}
          onChange={e => dispatch({ type: 'set', field: 'title', value: e.target.value })}
          placeholder="Например: расчёт сметы для гражданского объекта"
          className="rounded-xl"
        />
      </Field>
      <Field label="Описание задачи">
        <Textarea
          rows={5}
          value={form.description}
          onChange={e => dispatch({ type: 'set', field: 'description', value: e.target.value })}
          placeholder="Что нужно сделать, какие материалы предоставлены, формат сдачи."
          className="rounded-xl"
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Бюджет, ₽" hint="Сумму вносите на платформу при публикации — это и есть ваша подпись НЭП.">
          <Input
            type="number"
            inputMode="numeric"
            value={form.total_budget}
            onChange={e => dispatch({ type: 'set', field: 'total_budget', value: e.target.value })}
            placeholder="5000"
            className="rounded-xl"
          />
        </Field>
        <Field label="Дедлайн">
          <Input
            type="datetime-local"
            value={form.deadline}
            onChange={e => dispatch({ type: 'set', field: 'deadline', value: e.target.value })}
            className="rounded-xl"
          />
        </Field>
      </div>
      <Field label="Комментарий к оплате" hint="Опционально">
        <Input
          value={form.note}
          onChange={e => dispatch({ type: 'set', field: 'note', value: e.target.value })}
          placeholder="После сдачи, на карту, по договору…"
          className="rounded-xl"
        />
      </Field>
      <LateFeeFields form={form} dispatch={dispatch} />
    </div>
  )
}

function LateFeeFields({ form, dispatch }: StepProps) {
  const [open, setOpen] = useState(false)
  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="text-xs text-muted-foreground hover:text-foreground inline-flex items-center gap-1"
      >
        Штрафы за просрочку
        <span className="text-muted-foreground/60">
          ({form.late_fee_pct_per_day}% / день, до {form.late_fee_cap_pct}%)
        </span>
      </button>
    )
  }
  return (
    <div className="rounded-2xl bg-muted/40 p-3.5 space-y-3">
      <div className="grid grid-cols-2 gap-3">
        <Field label="% в день">
          <Input
            type="number" min={0} max={100} step={0.5}
            value={form.late_fee_pct_per_day}
            onChange={e => dispatch({
              type: 'set', field: 'late_fee_pct_per_day', value: Number(e.target.value || 0),
            })}
            className="rounded-xl bg-background"
          />
        </Field>
        <Field label="Максимум, %">
          <Input
            type="number" min={0} max={100} step={1}
            value={form.late_fee_cap_pct}
            onChange={e => dispatch({
              type: 'set', field: 'late_fee_cap_pct', value: Number(e.target.value || 0),
            })}
            className="rounded-xl bg-background"
          />
        </Field>
      </div>
      <p className="text-[11px] text-muted-foreground">
        При просрочке из выплаты вычтется {form.late_fee_pct_per_day}% × дней (не более {form.late_fee_cap_pct}%).
      </p>
    </div>
  )
}

function StepTargeting({ form, dispatch }: StepProps) {
  return (
    <div className="space-y-4">
      <Field label="Кому отправить">
        <div className="flex gap-1.5">
          <Choice active={form.mode === 'named'} onClick={() => dispatch({ type: 'mode', mode: 'named' })}>
            Конкретному
          </Choice>
          <Choice active={form.mode === 'open'} onClick={() => dispatch({ type: 'mode', mode: 'open' })}>
            Всем
          </Choice>
          <Choice active={form.mode === 'broadcast'} onClick={() => dispatch({ type: 'mode', mode: 'broadcast' })}>
            Конкурс
          </Choice>
        </div>
      </Field>

      {form.mode === 'named' && (
        <Field label="Студент">
          <StudentPicker selected={form.student} onSelect={s => dispatch({ type: 'student', student: s })} />
        </Field>
      )}

      {form.mode === 'open' && (
        <p className="text-sm text-muted-foreground rounded-2xl bg-muted/40 px-4 py-3">
          Задача будет видна всем студентам. Кто откликнется первым и подойдёт, тот и берётся в работу.
        </p>
      )}

      {form.mode === 'broadcast' && <BroadcastSettings form={form} dispatch={dispatch} />}

      <Field label="Формат выполнения">
        <div className="flex gap-1.5">
          <Choice
            active={form.assignment_kind === 'individual'}
            onClick={() => dispatch({ type: 'set', field: 'assignment_kind', value: 'individual' })}
          >
            Индивидуально
          </Choice>
          <Choice
            active={form.assignment_kind === 'group'}
            onClick={() => dispatch({ type: 'set', field: 'assignment_kind', value: 'group' })}
          >
            Группой
          </Choice>
        </div>
      </Field>
    </div>
  )
}

function BroadcastSettings({ form, dispatch }: StepProps) {
  return (
    <div className="rounded-2xl bg-muted/40 p-4 space-y-4">
      <Field label="Как выбираем исполнителя">
        <div className="flex flex-wrap gap-1.5">
          <Choice
            active={form.selection_mode === 'first_come'}
            onClick={() => dispatch({ type: 'set', field: 'selection_mode', value: 'first_come' })}
          >
            Первый отклик
          </Choice>
          <Choice
            active={form.selection_mode === 'manual_pick'}
            onClick={() => dispatch({ type: 'set', field: 'selection_mode', value: 'manual_pick' })}
          >
            По заявкам
          </Choice>
          <Choice
            active={form.selection_mode === 'contest'}
            onClick={() => dispatch({ type: 'set', field: 'selection_mode', value: 'contest' })}
          >
            Конкурс работ
          </Choice>
        </div>
      </Field>
      <Field label="Правило оплаты">
        <div className="flex flex-wrap gap-1.5">
          <Choice
            active={form.payment_rule === 'single_winner'}
            onClick={() => dispatch({ type: 'set', field: 'payment_rule', value: 'single_winner' })}
          >
            Победителю
          </Choice>
          <Choice
            active={form.payment_rule === 'split_top_n'}
            onClick={() => dispatch({ type: 'set', field: 'payment_rule', value: 'split_top_n' })}
          >
            Топ-N
          </Choice>
          <Choice
            active={form.payment_rule === 'equal_all_accepted'}
            onClick={() => dispatch({ type: 'set', field: 'payment_rule', value: 'equal_all_accepted' })}
          >
            Поровну
          </Choice>
        </div>
      </Field>
      {form.payment_rule === 'split_top_n' && (
        <Field label="Сколько победителей">
          <Input
            type="number" min={2} max={50}
            value={form.winner_count}
            onChange={e => dispatch({ type: 'set', field: 'winner_count', value: Number(e.target.value || 1) })}
            className="rounded-xl bg-background"
          />
        </Field>
      )}
    </div>
  )
}

function StepTerms({ form }: StepProps) {
  const meta = TEMPLATES[form.template] ?? TEMPLATES.general
  return (
    <div className="space-y-4">
      <div className="rounded-2xl bg-muted/40 p-4 space-y-2 text-sm">
        <SummaryRow label="Шаблон" value={meta.label} />
        <SummaryRow label="Название" value={form.title || '—'} />
        <SummaryRow label="Бюджет" value={form.total_budget ? `${form.total_budget} ${form.currency}` : '—'} />
        <SummaryRow label="Дедлайн" value={form.deadline ? new Date(form.deadline).toLocaleString('ru') : '—'} />
        <SummaryRow label="Адресация" value={modeText(form)} />
        <SummaryRow label="Формат" value={form.assignment_kind === 'group' ? 'Группой' : 'Индивидуально'} />
      </div>
      <div className="rounded-2xl bg-sky-50/60 px-4 py-3 text-xs text-sky-900 space-y-1">
        <p className="font-medium">Подписание НЭП</p>
        <p className="text-sky-900/80">
          После создания вам и студенту нужно подписать соглашение через одноразовый код (ФЗ-63).
          Чат и канбан откроются после двусторонней подписи.
        </p>
      </div>
      <p className="text-xs text-muted-foreground">
        Формат сдачи: {meta.hint}
      </p>
    </div>
  )
}

function modeText(form: Form): string {
  if (form.mode === 'named') return form.student ? `Именная · ${form.student.name}` : 'Именная (не выбран)'
  if (form.mode === 'open') return 'Всем студентам, первый откликнувшийся'
  return `Конкурс · ${form.selection_mode}`
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-muted-foreground text-xs">{label}</span>
      <span className="text-right text-foreground/90 truncate">{value}</span>
    </div>
  )
}

function isStepValid(form: Form, step: number): boolean {
  if (step === 1) return TEMPLATE_KEYS.includes(form.template)
  if (step === 2) {
    const budgetOk = Number(form.total_budget) > 0
    return form.title.trim().length >= 2 && form.description.trim().length >= 10 && budgetOk
  }
  if (step === 3) {
    if (form.mode === 'named') return form.student !== null
    return true
  }
  return true
}

interface CreatePayload {
  title: string
  description: string
  template: SideJobTemplate
  mode: SideJobMode
  assignment_kind: AssignmentKind
  selection_mode: SelectionMode
  payment_rule: PaymentRule
  winner_count: number
  total_budget: number | null
  currency: string
  deadline: string | null
  student_id: string | null
  compensation: {
    amount: number | null
    currency: string
    note: string | null
    late_fee_pct_per_day: number
    late_fee_cap_pct: number
  }
}

function buildPayload(form: Form): CreatePayload {
  const amount = form.total_budget ? Number(form.total_budget) : null
  return {
    title: form.title.trim(),
    description: form.description.trim(),
    template: form.template,
    mode: form.mode,
    assignment_kind: form.assignment_kind,
    selection_mode: form.selection_mode,
    payment_rule: form.payment_rule,
    winner_count: form.payment_rule === 'split_top_n' ? Math.max(2, form.winner_count) : 1,
    total_budget: amount,
    currency: form.currency,
    deadline: form.deadline || null,
    student_id: form.mode === 'named' ? form.student?.id ?? null : null,
    compensation: {
      amount, currency: form.currency, note: form.note || null,
      late_fee_pct_per_day: form.late_fee_pct_per_day,
      late_fee_cap_pct: form.late_fee_cap_pct,
    },
  }
}

interface ProgressProps {
  step: number
  onJump: (n: number) => void
}

function Progress({ step, onJump }: ProgressProps) {
  return (
    <ol className="flex items-center gap-1.5">
      {STEPS.map(s => {
        const done = s.n < step
        const active = s.n === step
        return (
          <li key={s.n} className="flex-1">
            <button
              type="button"
              onClick={() => done && onJump(s.n)}
              disabled={!done}
              className={`block w-full h-1 rounded-full transition-colors ${
                done ? 'bg-foreground cursor-pointer' : active ? 'bg-foreground/50' : 'bg-muted'
              }`}
              aria-label={`Шаг ${s.n}: ${s.title}`}
            />
          </li>
        )
      })}
    </ol>
  )
}

interface StepBodyProps {
  step: number
  form: Form
  dispatch: React.Dispatch<Action>
}

function StepBody({ step, form, dispatch }: StepBodyProps) {
  if (step === 1) return <StepTemplate form={form} dispatch={dispatch} />
  if (step === 2) return <StepDescription form={form} dispatch={dispatch} />
  if (step === 3) return <StepTargeting form={form} dispatch={dispatch} />
  return <StepTerms form={form} dispatch={dispatch} />
}

export default function EmployerSideJobForm() {
  const [form, dispatch] = useReducer(reducer, INITIAL)
  const [step, setStep] = useState(1)
  const [saving, setSaving] = useState(false)
  const navigate = useNavigate()

  const next = () => {
    if (!isStepValid(form, step)) {
      toast.error('Заполните обязательные поля')
      return
    }
    setStep(s => Math.min(4, s + 1))
  }

  const submit = async () => {
    if (!isStepValid(form, 3)) return toast.error('Проверьте адресацию задачи')
    setSaving(true)
    try {
      const job = await sideJobApi.create(buildPayload(form))
      if (job.payment_url) {
        toast.success('Переходим к оплате бюджета через Т-Банк…')
        safeRedirect(job.payment_url)
        return
      }
      toast.success('Подработка опубликована · бюджет захолдирован, НЭП подписана')
      navigate(`/employer/side-jobs/${job.id}`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка создания')
    } finally {
      setSaving(false)
    }
  }

  const currentStep = STEPS[step - 1]

  return (
    <div className="max-w-2xl mx-auto px-4 sm:p-6 pb-28 sm:pb-6 space-y-6">
      <button
        type="button"
        onClick={() => navigate('/employer/side-jobs')}
        className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
      >
        <ArrowLeft className="size-3.5" />К списку
      </button>

      <header className="space-y-3">
        <div className="space-y-1">
          <p className="text-[11px] uppercase tracking-wide text-muted-foreground">
            Шаг {step} из {STEPS.length}
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">{currentStep.title}</h1>
          <p className="text-sm text-muted-foreground">{currentStep.hint}</p>
        </div>
        <Progress step={step} onJump={setStep} />
      </header>

      <StepBody step={step} form={form} dispatch={dispatch} />

      <div className="fixed inset-x-0 bottom-0 sm:static z-40 bg-background/95 backdrop-blur sm:bg-transparent border-t sm:border-0 border-border/50">
        <div className="max-w-2xl mx-auto px-4 sm:px-0 py-3 sm:py-0 flex items-center justify-between gap-3">
          <Button
            variant="ghost"
            size="sm"
            className="rounded-xl"
            onClick={() => setStep(s => Math.max(1, s - 1))}
            disabled={step === 1}
          >
            Назад
          </Button>
          {step < 4 ? (
            <Button size="sm" className="rounded-xl" onClick={next}>
              Дальше
            </Button>
          ) : (
            <Button size="sm" className="rounded-xl" onClick={submit} disabled={saving}>
              <Check className="size-4 mr-1" />
              {saving ? 'Публикация…' : 'Внести сумму и опубликовать'}
            </Button>
          )}
        </div>
      </div>
    </div>
  )
}
