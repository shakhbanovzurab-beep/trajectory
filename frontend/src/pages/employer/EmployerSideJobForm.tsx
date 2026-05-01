import { useReducer, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { toast } from 'sonner'
import { sideJobApi } from '@/src/lib/sideJobApi'
import StudentPicker, { StudentHit } from '@/src/components/side-jobs/StudentPicker'

interface FormState {
  title: string
  description: string
  deadline: string
  amount: string
  note: string
}

type Action = { field: keyof FormState; value: string }

const INITIAL: FormState = { title: '', description: '', deadline: '', amount: '', note: '' }

function reducer(s: FormState, a: Action): FormState {
  return { ...s, [a.field]: a.value }
}

function isValid(s: FormState, mode: 'named' | 'open', student: StudentHit | null): boolean {
  if (s.title.trim().length < 2 || s.description.trim().length < 10) return false
  return mode === 'open' || student !== null
}

export default function EmployerSideJobForm() {
  const [state, dispatch] = useReducer(reducer, INITIAL)
  const [mode, setMode] = useState<'named' | 'open'>('named')
  const [student, setStudent] = useState<StudentHit | null>(null)
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()

  const set = (field: keyof FormState) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
    dispatch({ field, value: e.target.value })

  const switchMode = (m: 'named' | 'open') => { setMode(m); setStudent(null) }

  const submit = async () => {
    if (!isValid(state, mode, student)) return toast.error('Заполните обязательные поля')
    setLoading(true)
    try {
      const job = await sideJobApi.create({
        title: state.title,
        description: state.description,
        student_id: mode === 'named' ? student?.id : null,
        deadline: state.deadline || null,
        compensation: {
          amount: state.amount ? Number(state.amount) : null,
          currency: 'RUB',
          note: state.note || null,
        },
      })
      toast.success('Подработка создана')
      navigate(`/employer/side-jobs/${job.id}`)
    } catch {
      toast.error('Ошибка создания')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="max-w-xl mx-auto p-6 space-y-5">
      <h1 className="text-xl font-bold">Новая подработка</h1>

      <Field label="Название *">
        <Input value={state.title} onChange={set('title')} placeholder="Разработать ситуационный план…" />
      </Field>

      <Field label="Описание задачи *">
        <textarea
          value={state.description}
          onChange={set('description')}
          rows={5}
          className="w-full p-3 rounded-md border border-input bg-background text-sm"
          placeholder="Подробное описание работы…"
        />
      </Field>

      <Field label="Кому адресована подработка *">
        <div className="flex gap-2">
          <ModeBtn active={mode === 'named'} onClick={() => switchMode('named')}>Конкретному студенту</ModeBtn>
          <ModeBtn active={mode === 'open'} onClick={() => switchMode('open')}>Всем студентам</ModeBtn>
        </div>
        {mode === 'named' && <StudentPicker selected={student} onSelect={setStudent} />}
        {mode === 'open' && (
          <p className="mt-2 text-sm text-muted-foreground">
            Предложение увидят все студенты. После публикации любой может откликнуться.
          </p>
        )}
      </Field>

      <Field label="Дедлайн">
        <Input type="datetime-local" value={state.deadline} onChange={set('deadline')} />
      </Field>

      <Field label="Вознаграждение (₽)">
        <Input type="number" value={state.amount} onChange={set('amount')} placeholder="0" />
      </Field>

      <Field label="Комментарий к оплате">
        <Input value={state.note} onChange={set('note')} placeholder="После сдачи, по договору…" />
      </Field>

      <Button onClick={submit} disabled={loading || !isValid(state, mode, student)}>
        {mode === 'named' ? 'Создать и отправить приглашение' : 'Создать подработку'}
      </Button>
    </div>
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

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <span className="text-sm font-medium block">{label}</span>
      {children}
    </div>
  )
}
