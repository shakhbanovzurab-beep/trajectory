import { useEffect, useReducer } from 'react'
import { useParams, useNavigate } from 'react-router-dom'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { Label } from '@/src/components/ui/label'
import { Textarea } from '@/src/components/ui/textarea'
import { sideJobApi } from '@/src/lib/sideJobApi'

type State = {
  title: string
  description: string
  deadline: string
  loading: boolean
  saving: boolean
  error: string
}

type Action =
  | { type: 'loaded'; title: string; description: string; deadline: string }
  | { type: 'set'; field: 'title' | 'description' | 'deadline'; value: string }
  | { type: 'saving' }
  | { type: 'error'; msg: string }

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'loaded': return { ...s, title: a.title, description: a.description, deadline: a.deadline, loading: false }
    case 'set': return { ...s, [a.field]: a.value }
    case 'saving': return { ...s, saving: true, error: '' }
    case 'error': return { ...s, saving: false, error: a.msg }
    default: return s
  }
}

export default function EmployerSideJobEdit() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const [state, dispatch] = useReducer(reducer, {
    title: '', description: '', deadline: '', loading: true, saving: false, error: '',
  })

  useEffect(() => {
    if (!id) return
    sideJobApi.get(id).then(job => dispatch({
      type: 'loaded',
      title: job.title,
      description: job.description,
      deadline: job.deadline ? job.deadline.substring(0, 10) : '',
    }))
  }, [id])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!id) return
    dispatch({ type: 'saving' })
    try {
      await sideJobApi.update(id, {
        title: state.title.trim(),
        description: state.description.trim(),
        deadline: state.deadline || null,
      })
      navigate(`/employer/side-jobs/${id}`)
    } catch (err) {
      dispatch({ type: 'error', msg: err instanceof Error ? err.message : 'Ошибка сохранения' })
    }
  }

  if (state.loading) return <p className="p-6 text-sm text-muted-foreground">Загрузка…</p>

  return (
    <div className="max-w-xl mx-auto p-6">
      <h1 className="text-xl font-bold mb-6">Редактировать подработку</h1>
      <form onSubmit={handleSubmit} className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="title">Название</Label>
          <Input
            id="title"
            value={state.title}
            onChange={e => dispatch({ type: 'set', field: 'title', value: e.target.value })}
            required
            minLength={2}
            maxLength={200}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="description">Описание</Label>
          <Textarea
            id="description"
            value={state.description}
            onChange={e => dispatch({ type: 'set', field: 'description', value: e.target.value })}
            rows={6}
            required
            minLength={10}
          />
        </div>

        <div className="space-y-1.5">
          <Label htmlFor="deadline">Дедлайн (необязательно)</Label>
          <Input
            id="deadline"
            type="date"
            value={state.deadline}
            onChange={e => dispatch({ type: 'set', field: 'deadline', value: e.target.value })}
          />
        </div>

        {state.error && (
          <p className="text-sm text-destructive">{state.error}</p>
        )}

        <div className="flex gap-3">
          <Button type="submit" disabled={state.saving}>
            {state.saving ? 'Сохранение…' : 'Сохранить'}
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={() => navigate(`/employer/side-jobs/${id}`)}
          >
            Отмена
          </Button>
        </div>
      </form>
    </div>
  )
}
