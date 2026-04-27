import { useEffect, useReducer, useState } from 'react'
import { Link } from 'react-router-dom'
import { learnApi } from '@/src/lib/learnApi'
import { Button } from '@/src/components/ui/button'
import { Card, CardContent } from '@/src/components/ui/card'
import { Input } from '@/src/components/ui/input'
import { Skeleton } from '@/src/components/ui/skeleton'
import { Badge } from '@/src/components/ui/badge'
import { toast } from 'sonner'
import {
  Sprout, Plus, Pencil, Trash2, ExternalLink,
} from 'lucide-react'

interface AdminCourseRow {
  id: number
  slug: string
  title: string
  status: string
  is_pro_only?: boolean
  difficulty?: string
  duration_hours?: number
  updated_at?: string
  published_at?: string | null
}

interface State {
  courses: AdminCourseRow[]
  stats: Record<string, number> | null
  loading: boolean
  newSlug: string
  newTitle: string
  creating: boolean
  seeding: boolean
  deletingId: number | null
}

type Action =
  | { type: 'loaded'; courses: AdminCourseRow[]; stats: Record<string, number> }
  | { type: 'load-fail' }
  | { type: 'slug'; value: string }
  | { type: 'title'; value: string }
  | { type: 'creating'; value: boolean }
  | { type: 'seeding'; value: boolean }
  | { type: 'deleting'; value: number | null }

const _initial: State = {
  courses: [], stats: null, loading: true,
  newSlug: '', newTitle: '',
  creating: false, seeding: false, deletingId: null,
}

function _reduce(state: State, action: Action): State {
  switch (action.type) {
    case 'loaded':
      return {
        ...state, courses: action.courses, stats: action.stats, loading: false,
      }
    case 'load-fail': return { ...state, loading: false }
    case 'slug': return { ...state, newSlug: action.value }
    case 'title': return { ...state, newTitle: action.value }
    case 'creating':
      return action.value
        ? { ...state, creating: true }
        : { ...state, creating: false, newSlug: '', newTitle: '' }
    case 'seeding': return { ...state, seeding: action.value }
    case 'deleting': return { ...state, deletingId: action.value }
  }
}

function _slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}

export default function AdminCourses() {
  const [state, dispatch] = useReducer(_reduce, _initial)
  const [confirmDelete, setConfirmDelete] = useState<AdminCourseRow | null>(null)

  const load = async () => {
    try {
      const [list, overview] = await Promise.all([
        learnApi.authorCourses() as unknown as Promise<AdminCourseRow[]>,
        learnApi.adminAnalyticsOverview(),
      ])
      dispatch({ type: 'loaded', courses: list, stats: overview })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка загрузки')
      dispatch({ type: 'load-fail' })
    }
  }

  useEffect(() => { load() }, [])

  const createCourse = async () => {
    const slug = _slugify(state.newSlug || state.newTitle)
    const title = state.newTitle.trim()
    if (slug.length < 3) { toast.error('Slug короче 3 символов'); return }
    if (title.length < 3) { toast.error('Title короче 3 символов'); return }
    dispatch({ type: 'creating', value: true })
    try {
      await learnApi.createCourse({
        slug, title,
        description: '', tags: [], difficulty: 'intermediate',
        duration_hours: 10, is_pro_only: true,
      })
      toast.success(`Курс «${title}» создан`)
      dispatch({ type: 'creating', value: false })
      await load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Не удалось создать курс')
      dispatch({ type: 'creating', value: false })
    }
  }

  const seedPilot = async () => {
    dispatch({ type: 'seeding', value: true })
    try {
      const result = await learnApi.adminSeedPilot()
      toast.success(`Пилотный курс создан: ${String(result.course_slug)}`)
      await load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка seed')
    } finally {
      dispatch({ type: 'seeding', value: false })
    }
  }

  const removeCourse = async (course: AdminCourseRow) => {
    dispatch({ type: 'deleting', value: course.id })
    try {
      await learnApi.deleteCourse(course.id)
      toast.success(`Курс «${course.title}» удалён`)
      setConfirmDelete(null)
      await load()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Не удалось удалить')
    } finally {
      dispatch({ type: 'deleting', value: null })
    }
  }

  if (state.loading) {
    return (
      <div className="p-6 space-y-4">
        <Skeleton className="h-10 w-64" />
        <Skeleton className="h-40" />
      </div>
    )
  }

  return (
    <div className="p-6 space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl font-bold">LMS — курсы</h1>
        <Button variant="outline" onClick={seedPilot} disabled={state.seeding}>
          <Sprout className="w-4 h-4 mr-2" />
          {state.seeding ? 'Создаём…' : 'Seed: пилотный курс'}
        </Button>
      </div>

      {state.stats && (
        <div className="grid grid-cols-2 md:grid-cols-5 gap-3">
          <Card><CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Курсов</p>
            <p className="text-2xl font-bold">{state.stats.courses_total ?? 0}</p>
          </CardContent></Card>
          <Card><CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Опубликованы</p>
            <p className="text-2xl font-bold">{state.stats.courses_published ?? 0}</p>
          </CardContent></Card>
          <Card><CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Enrollments</p>
            <p className="text-2xl font-bold">{state.stats.enrollments_total ?? 0}</p>
          </CardContent></Card>
          <Card><CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Завершили курс</p>
            <p className="text-2xl font-bold">{state.stats.enrollments_completed ?? 0}</p>
          </CardContent></Card>
          <Card><CardContent className="p-4">
            <p className="text-xs text-muted-foreground">Шагов пройдено</p>
            <p className="text-2xl font-bold">{state.stats.steps_completed_total ?? 0}</p>
          </CardContent></Card>
        </div>
      )}

      <Card>
        <CardContent className="p-4 space-y-3">
          <p className="text-sm font-semibold">Новый курс</p>
          <div className="grid grid-cols-1 md:grid-cols-[1fr_auto] gap-2">
            <Input
              placeholder="Название курса"
              value={state.newTitle}
              onChange={(e) => dispatch({ type: 'title', value: e.target.value })}
              onKeyDown={(e) => { if (e.key === 'Enter') createCourse() }}
            />
            <Button onClick={createCourse} disabled={state.creating}>
              <Plus className="w-4 h-4 mr-1" />
              {state.creating ? 'Создаём…' : 'Создать'}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">
            После создания откроется полный редактор в блочном стиле: модули,
            уроки, шаги всех типов — без необходимости писать JSON.
          </p>
        </CardContent>
      </Card>

      <div className="space-y-2">
        {state.courses.length === 0 ? (
          <Card><CardContent className="p-8 text-center text-muted-foreground">
            Пока ни одного курса. Создайте новый или нажмите «Seed: пилотный курс».
          </CardContent></Card>
        ) : state.courses.map((c) => (
          <Card key={c.id}>
            <CardContent className="p-4 flex items-center justify-between gap-3">
              <div className="flex-1 min-w-0">
                <p className="font-medium truncate">{c.title}</p>
                <p className="text-xs text-muted-foreground font-mono truncate">
                  {c.slug}
                </p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Badge variant={c.status === 'published' ? 'default' : 'secondary'}>
                  {c.status}
                </Badge>
                {c.is_pro_only && <Badge variant="outline">Pro</Badge>}
                <Link to={`/learn/author/${c.slug}`}>
                  <Button size="sm" variant="outline">
                    <Pencil className="w-3.5 h-3.5 mr-1" />
                    Редактировать
                  </Button>
                </Link>
                <Link to={`/learn/${c.slug}`}>
                  <Button size="sm" variant="ghost">
                    <ExternalLink className="w-3.5 h-3.5" />
                  </Button>
                </Link>
                <Button
                  size="sm" variant="ghost"
                  className="text-rose-500 hover:text-rose-600"
                  onClick={() => setConfirmDelete(c)}
                  disabled={state.deletingId === c.id}
                  title="Удалить курс"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {confirmDelete && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog" aria-modal="true">
          <div className="bg-card rounded-xl border border-border p-6 max-w-md w-full space-y-4">
            <h3 className="text-lg font-semibold">Удалить курс?</h3>
            <p className="text-sm text-muted-foreground">
              Вы удаляете <strong>{confirmDelete.title}</strong> и все его
              модули, уроки, шаги, enrollments, прогресс студентов, сертификаты,
              комментарии ревью. Действие необратимое.
            </p>
            <div className="flex justify-end gap-2">
              <Button variant="ghost" onClick={() => setConfirmDelete(null)}>
                Отмена
              </Button>
              <Button
                variant="destructive"
                onClick={() => removeCourse(confirmDelete)}
                disabled={state.deletingId !== null}
              >
                <Trash2 className="w-4 h-4 mr-1" />
                Удалить навсегда
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
