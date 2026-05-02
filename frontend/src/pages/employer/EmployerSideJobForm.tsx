import { useReducer, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { ChevronLeft, ChevronRight } from 'lucide-react'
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
import TemplateBadge, { TEMPLATES } from '@/src/components/side-jobs/TemplateBadge'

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

interface StepShellProps {
  step: number
  total: number
  title: string
  hint?: string
  children: React.ReactNode
}

function StepShell({ step, total, title, hint, children }: StepShellProps) {
  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <p className="text-xs uppercase tracking-wide text-muted-foreground">Шаг {step} из {total}</p>
        <h2 className="text-lg font-semibold">{title}</h2>
        {hint && <p className="text-sm text-muted-foreground">{hint}</p>}
      </div>
      {children}
    </div>
  )
}

interface StepProps {
  form: Form
  dispatch: React.Dispatch<Action>
}

function StepTemplate({ form, dispatch }: StepProps) {
  return (
    <StepShell step={1} total={4} title="Тип задачи" hint="Шаблон определит формат сдачи и правила проверки.">
      <div className="grid gap-2 sm:grid-cols-2">
        {TEMPLATE_KEYS.map(t => (
          <button
            key={t}
            type="button"
            onClick={() => dispatch({ type: 'set', field: 'template', value: t })}
            className={`rounded-lg border-2 p-3 text-left transition-colors ${
              form.template === t ? 'border-primary bg-primary/5' : 'border-transparent bg-muted/40 hover:bg-muted'
            }`}
          >
            <TemplateBadge template={t} variant="card" className="border-none p-0 bg-transparent" />
          </button>
        ))}
      </div>
    </StepShell>
  )
}

function StepDescription({ form, dispatch }: StepProps) {
  return (
    <StepShell step={2} total={4} title="Описание и бюджет">
      <Field label="Название *">
        <Input
          value={form.title}
          onChange={e => dispatch({ type: 'set', field: 'title', value: e.target.value })}
          placeholder="Например: расчёт сметы для гражданского объекта"
        />
      </Field>
      <Field label="Описание задачи *">
        <Textarea
          rows={5}
          value={form.description}
          onChange={e => dispatch({ type: 'set', field: 'description', value: e.target.value })}
          placeholder="Что нужно сделать, какие материалы предоставлены, формат сдачи."
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Бюджет, ₽">
          <Input
            type="number"
            inputMode="numeric"
            value={form.total_budget}
            onChange={e => dispatch({ type: 'set', field: 'total_budget', value: e.target.value })}
            placeholder="например 5000"
          />
        </Field>
        <Field label="Дедлайн">
          <Input
            type="datetime-local"
            value={form.deadline}
            onChange={e => dispatch({ type: 'set', field: 'deadline', value: e.target.value })}
          />
        </Field>
      </div>
      <Field label="Комментарий к оплате (опционально)">
        <Input
          value={form.note}
          onChange={e => dispatch({ type: 'set', field: 'note', value: e.target.value })}
          placeholder="После сдачи, на карту, по договору…"
        />
      </Field>
    </StepShell>
  )
}

function ModeBtn({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex-1 py-2 rounded-lg border-2 text-sm font-medium transition-colors ${
        active ? 'border-primary bg-primary/5' : 'border-transparent bg-muted/50 hover:bg-muted'
      }`}
    >
      {children}
    </button>
  )
}

function StepTargeting({ form, dispatch }: StepProps) {
  return (
    <StepShell step={3} total={4} title="Кому отправляем">
      <Field label="Адресация">
        <div className="flex gap-2">
          <ModeBtn active={form.mode === 'named'} onClick={() => dispatch({ type: 'mode', mode: 'named' })}>
            Конкретному
          </ModeBtn>
          <ModeBtn active={form.mode === 'open'} onClick={() => dispatch({ type: 'mode', mode: 'open' })}>
            Всем
          </ModeBtn>
          <ModeBtn active={form.mode === 'broadcast'} onClick={() => dispatch({ type: 'mode', mode: 'broadcast' })}>
            Конкурс
          </ModeBtn>
        </div>
      </Field>

      {form.mode === 'named' && (
        <Field label="Студент *">
          <StudentPicker selected={form.student} onSelect={s => dispatch({ type: 'student', student: s })} />
        </Field>
      )}

      {form.mode === 'open' && (
        <p className="text-sm text-muted-foreground">
          Задача будет видна всем студентам. Кто откликнется первым и подойдёт — тот и берётся в работу.
        </p>
      )}

      {form.mode === 'broadcast' && (
        <BroadcastSettings form={form} dispatch={dispatch} />
      )}

      <Field label="Формат выполнения">
        <div className="flex gap-2">
          <ModeBtn
            active={form.assignment_kind === 'individual'}
            onClick={() => dispatch({ type: 'set', field: 'assignment_kind', value: 'individual' })}
          >
            Индивидуально
          </ModeBtn>
          <ModeBtn
            active={form.assignment_kind === 'group'}
            onClick={() => dispatch({ type: 'set', field: 'assignment_kind', value: 'group' })}
          >
            Группой
          </ModeBtn>
        </div>
      </Field>
    </StepShell>
  )
}

function BroadcastSettings({ form, dispatch }: StepProps) {
  return (
    <div className="space-y-3 rounded-lg border bg-muted/20 p-3">
      <Field label="Как выбираем исполнителя">
        <div className="flex flex-wrap gap-2">
          <ModeBtn
            active={form.selection_mode === 'first_come'}
            onClick={() => dispatch({ type: 'set', field: 'selection_mode', value: 'first_come' })}
          >
            Первый отклик
          </ModeBtn>
          <ModeBtn
            active={form.selection_mode === 'manual_pick'}
            onClick={() => dispatch({ type: 'set', field: 'selection_mode', value: 'manual_pick' })}
          >
            По заявкам
          </ModeBtn>
          <ModeBtn
            active={form.selection_mode === 'contest'}
            onClick={() => dispatch({ type: 'set', field: 'selection_mode', value: 'contest' })}
          >
            По работам (конкурс)
          </ModeBtn>
        </div>
      </Field>
      <Field label="Правило оплаты">
        <div className="flex flex-wrap gap-2">
          <ModeBtn
            active={form.payment_rule === 'single_winner'}
            onClick={() => dispatch({ type: 'set', field: 'payment_rule', value: 'single_winner' })}
          >
            Победителю
          </ModeBtn>
          <ModeBtn
            active={form.payment_rule === 'split_top_n'}
            onClick={() => dispatch({ type: 'set', field: 'payment_rule', value: 'split_top_n' })}
          >
            Разделить между топ-N
          </ModeBtn>
          <ModeBtn
            active={form.payment_rule === 'equal_all_accepted'}
            onClick={() => dispatch({ type: 'set', field: 'payment_rule', value: 'equal_all_accepted' })}
          >
            Поровну всем принятым
          </ModeBtn>
        </div>
      </Field>
      {form.payment_rule === 'split_top_n' && (
        <Field label="Сколько победителей">
          <Input
            type="number"
            min={2}
            max={50}
            value={form.winner_count}
            onChange={e => dispatch({ type: 'set', field: 'winner_count', value: Number(e.target.value || 1) })}
          />
        </Field>
      )}
    </div>
  )
}

function StepTerms({ form }: StepProps) {
  const meta = TEMPLATES[form.template] ?? TEMPLATES.general
  return (
    <StepShell
      step={4}
      total={4}
      title="Условия и НЭП"
      hint="После создания вам и студенту нужно будет подписать соглашение через одноразовый код (НЭП по ФЗ-63)."
    >
      <div className="rounded-lg border bg-muted/20 p-3 text-sm space-y-1">
        <p className="font-medium">Сводка</p>
        <SummaryRow label="Шаблон" value={meta.label} />
        <SummaryRow label="Название" value={form.title || '—'} />
        <SummaryRow label="Бюджет" value={form.total_budget ? `${form.total_budget} ${form.currency}` : '—'} />
        <SummaryRow label="Дедлайн" value={form.deadline ? new Date(form.deadline).toLocaleString('ru') : '—'} />
        <SummaryRow label="Адресация" value={modeText(form)} />
        <SummaryRow label="Формат" value={form.assignment_kind === 'group' ? 'Группой' : 'Индивидуально'} />
      </div>
      <p className="text-xs text-muted-foreground">
        Требования к сдаче: {meta.hint}
      </p>
    </StepShell>
  )
}

function modeText(form: Form): string {
  if (form.mode === 'named') return form.student ? `Именная · ${form.student.name}` : 'Именная (студент не выбран)'
  if (form.mode === 'open') return 'Всем студентам, первый откликнувшийся'
  return `Конкурс · ${form.selection_mode} · ${form.payment_rule}`
}

function SummaryRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between gap-3">
      <span className="text-muted-foreground">{label}</span>
      <span className="text-right">{value}</span>
    </div>
  )
}

function isStepValid(form: Form, step: number): boolean {
  if (step === 1) return TEMPLATE_KEYS.includes(form.template)
  if (step === 2) return form.title.trim().length >= 2 && form.description.trim().length >= 10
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
  compensation: { amount: number | null; currency: string; note: string | null }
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
    compensation: { amount, currency: form.currency, note: form.note || null },
  }
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <span className="text-sm font-medium block">{label}</span>
      {children}
    </div>
  )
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
      toast.success('Подработка создана')
      navigate(`/employer/side-jobs/${job.id}`)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка создания')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="max-w-2xl mx-auto p-6 space-y-6">
      <div className="space-y-1">
        <h1 className="text-xl font-bold">Новая подработка</h1>
        <p className="text-sm text-muted-foreground">4 шага: шаблон → описание → адресация → подтверждение.</p>
      </div>

      {step === 1 && <StepTemplate form={form} dispatch={dispatch} />}
      {step === 2 && <StepDescription form={form} dispatch={dispatch} />}
      {step === 3 && <StepTargeting form={form} dispatch={dispatch} />}
      {step === 4 && <StepTerms form={form} dispatch={dispatch} />}

      <div className="flex items-center justify-between pt-2">
        <Button variant="ghost" size="sm" onClick={() => setStep(s => Math.max(1, s - 1))} disabled={step === 1}>
          <ChevronLeft className="w-4 h-4 mr-1" />Назад
        </Button>
        {step < 4 ? (
          <Button size="sm" onClick={next}>
            Дальше<ChevronRight className="w-4 h-4 ml-1" />
          </Button>
        ) : (
          <Button size="sm" onClick={submit} disabled={saving}>
            {saving ? 'Создание…' : 'Создать задачу'}
          </Button>
        )}
      </div>
    </div>
  )
}
