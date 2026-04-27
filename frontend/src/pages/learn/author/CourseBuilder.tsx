import { useEffect, useMemo, useReducer, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import {
  learnApi, type CourseTree, type LearnLesson,
  type LearnModule, type LearnStep,
} from '@/src/lib/learnApi'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { Textarea } from '@/src/components/ui/textarea'
import { Skeleton } from '@/src/components/ui/skeleton'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/src/components/ui/dropdown-menu'
import { toast } from 'sonner'
import {
  Plus, Trash2, ChevronLeft, ChevronDown, ChevronRight,
  Settings, Search, CloudOff, Cloud, BookOpen, Award, Image as ImageIcon,
  BarChart3,
  MoreHorizontal, Eye, CheckCircle2,
} from 'lucide-react'
import AddDialog from '@/src/components/learn/author/AddDialog'
import StepTypePalette, {
  paletteEntryByStepType, type StepTypeKey,
} from '@/src/components/learn/author/StepTypePalette'
import VisualStepEditor from '@/src/components/learn/author/VisualStepEditor'
import MediaLibrary from '@/src/components/learn/author/MediaLibrary'
import StepPreviewDrawer from '@/src/components/learn/author/StepPreviewDrawer'
import {
  blockTemplate, codeSnippetTemplate, gitTaskTemplate, notebookTemplate,
  projectTemplate, pythonTemplate, quizMatchTemplate, quizMultiTemplate,
  quizSingleTemplate, quizTextTemplate, sqlTemplate, tableTemplate,
  videoTemplate,
} from '@/src/components/learn/author/stepRegistry'
import '@/src/components/learn/author/author.css'

// ─── Course metadata panel ───────────────────────────────────────────────

interface MetaState {
  title: string
  subtitle: string
  description: string
  tags: string
  difficulty: string
  durationHours: number
  isProOnly: boolean
  status: string
  saving: boolean
  dirty: boolean
}

type MetaAction =
  | { type: 'hydrate'; tree: CourseTree }
  | { type: 'set'; field: keyof MetaState; value: string | number | boolean }
  | { type: 'saving'; value: boolean }
  | { type: 'clean' }

function _metaReduce(state: MetaState, action: MetaAction): MetaState {
  if (action.type === 'hydrate') {
    const c = action.tree.course
    return {
      title: c.title, subtitle: c.subtitle ?? '',
      description: c.description ?? '',
      tags: c.tags.join(', '), difficulty: c.difficulty,
      durationHours: c.duration_hours,
      isProOnly: c.is_pro_only, status: c.status,
      saving: false, dirty: false,
    }
  }
  if (action.type === 'set') {
    return { ...state, [action.field]: action.value, dirty: true }
  }
  if (action.type === 'clean') return { ...state, dirty: false, saving: false }
  return { ...state, saving: action.value }
}

function _initMeta(): MetaState {
  return {
    title: '', subtitle: '', description: '', tags: '',
    difficulty: 'intermediate', durationHours: 10,
    isProOnly: true, status: 'draft',
    saving: false, dirty: false,
  }
}

function CourseSettingsPanel({
  tree, onClose, onSaved,
}: { tree: CourseTree; onClose: () => void; onSaved: () => void }) {
  const [meta, dispatch] = useReducer(_metaReduce, undefined, _initMeta)
  useEffect(() => { dispatch({ type: 'hydrate', tree }) }, [tree.course.id])

  const save = async () => {
    dispatch({ type: 'saving', value: true })
    try {
      await learnApi.patchCourse(tree.course.id, {
        title: meta.title,
        subtitle: meta.subtitle || null,
        description: meta.description || null,
        tags: meta.tags.split(',').flatMap((raw) => {
          const t = raw.trim()
          return t ? [t] : []
        }),
        difficulty: meta.difficulty,
        duration_hours: meta.durationHours,
        is_pro_only: meta.isProOnly,
        status: meta.status,
      })
      toast.success('Настройки курса сохранены')
      dispatch({ type: 'clean' })
      onSaved()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка сохранения')
      dispatch({ type: 'saving', value: false })
    }
  }

  return (
    <div className="fixed inset-y-0 right-0 w-full max-w-md bg-card border-l
      border-border shadow-2xl z-50 overflow-y-auto" role="dialog">
      <div className="sticky top-0 flex items-center justify-between px-5 py-3
        border-b border-border bg-card z-10">
        <h3 className="font-semibold">Настройки курса</h3>
        <Button size="sm" variant="ghost" onClick={onClose}>
          <ChevronLeft className="w-4 h-4 rotate-180" />
        </Button>
      </div>
      <div className="p-5 space-y-4">
        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted-foreground">
            Название курса
          </span>
          <Input
            value={meta.title}
            onChange={(e) => dispatch({
              type: 'set', field: 'title', value: e.target.value,
            })}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Подзаголовок</span>
          <Input
            value={meta.subtitle}
            onChange={(e) => dispatch({
              type: 'set', field: 'subtitle', value: e.target.value,
            })}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted-foreground">
            Описание (markdown)
          </span>
          <Textarea
            rows={4}
            value={meta.description}
            onChange={(e) => dispatch({
              type: 'set', field: 'description', value: e.target.value,
            })}
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted-foreground">
            Теги (через запятую)
          </span>
          <Input
            value={meta.tags}
            onChange={(e) => dispatch({
              type: 'set', field: 'tags', value: e.target.value,
            })}
            placeholder="ml, python"
          />
        </label>
        <div className="grid grid-cols-2 gap-3">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted-foreground">Сложность</span>
            <select
              value={meta.difficulty}
              onChange={(e) => dispatch({
                type: 'set', field: 'difficulty', value: e.target.value,
              })}
              className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
            >
              <option value="beginner">Начальный</option>
              <option value="intermediate">Средний</option>
              <option value="advanced">Продвинутый</option>
            </select>
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted-foreground">Часов</span>
            <Input
              type="number" min={1} max={500}
              value={meta.durationHours}
              onChange={(e) => dispatch({
                type: 'set', field: 'durationHours',
                value: Number(e.target.value),
              })}
            />
          </label>
        </div>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Статус</span>
          <select
            value={meta.status}
            onChange={(e) => dispatch({
              type: 'set', field: 'status', value: e.target.value,
            })}
            className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
          >
            <option value="draft">Черновик</option>
            <option value="review">На проверке</option>
            <option value="published">Опубликован</option>
            <option value="archived">В архиве</option>
          </select>
        </label>
        <label className="flex items-center gap-2 text-sm">
          <input
            type="checkbox"
            checked={meta.isProOnly}
            onChange={(e) => dispatch({
              type: 'set', field: 'isProOnly', value: e.target.checked,
            })}
          />
          Только для Pro-подписчиков
        </label>
        <div className="flex justify-end pt-2">
          <Button onClick={save} disabled={meta.saving || !meta.dirty}>
            {meta.saving ? 'Сохранение…' : 'Сохранить'}
          </Button>
        </div>
      </div>
    </div>
  )
}

// ─── Helpers ─────────────────────────────────────────────────────────────

function _contentForPaletteKey(
  key: StepTypeKey,
): { step_type: string; content: Record<string, unknown> } {
  if (key === 'block') return { step_type: 'block', content: blockTemplate() }
  if (key === 'quiz-single') return { step_type: 'quiz', content: quizSingleTemplate() }
  if (key === 'quiz-multi') return { step_type: 'quiz', content: quizMultiTemplate() }
  if (key === 'quiz-text') return { step_type: 'quiz', content: quizTextTemplate() }
  if (key === 'quiz-match') return { step_type: 'quiz', content: quizMatchTemplate() }
  if (key === 'table') return { step_type: 'table', content: tableTemplate() }
  if (key === 'python') return { step_type: 'python', content: pythonTemplate() }
  if (key === 'sql') return { step_type: 'sql', content: sqlTemplate() }
  if (key === 'notebook') return { step_type: 'notebook', content: notebookTemplate() }
  if (key === 'video') return { step_type: 'video', content: videoTemplate() }
  if (key === 'project') return { step_type: 'project', content: projectTemplate() }
  if (key === 'git_task') return { step_type: 'git_task', content: gitTaskTemplate() }
  return { step_type: 'code_snippet', content: codeSnippetTemplate() }
}

function _defaultBlockTitle(key: StepTypeKey): string {
  if (key === 'block') return 'Теория'
  if (key === 'quiz-single') return 'Тест · один ответ'
  if (key === 'quiz-multi') return 'Тест · несколько ответов'
  if (key === 'quiz-text') return 'Тест · ввод ответа'
  if (key === 'quiz-match') return 'Тест · соединить пары'
  if (key === 'table') return 'Таблица данных'
  if (key === 'python') return 'Python-задача'
  if (key === 'sql') return 'SQL-задача'
  if (key === 'notebook') return 'Jupyter-notebook'
  if (key === 'video') return 'Видеоурок'
  if (key === 'project') return 'Проект'
  if (key === 'git_task') return 'Git-задача'
  return 'Код-сниппет'
}

// ─── Sidebar: module → lessons (no steps in the tree) ────────────────────

function LessonRow({
  lesson, active, onSelect, onRename, onRemove,
}: {
  lesson: LearnLesson
  active: boolean
  onSelect: () => void
  onRename: (title: string) => void
  onRemove: () => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(lesson.title)
  useEffect(() => setDraft(lesson.title), [lesson.title])

  const commitRename = () => {
    const next = draft.trim()
    if (next && next !== lesson.title) onRename(next)
    setEditing(false)
  }

  return (
    <div
      className={`group flex items-center gap-2 pl-6 pr-2 py-1.5 rounded-md
        cursor-pointer transition-colors ${
        active ? 'bg-primary/15 text-primary' : 'hover:bg-muted/60'
      }`}
      onClick={() => onSelect()}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => { if (e.key === 'Enter') onSelect() }}
    >
      <CloudOff className={`w-3.5 h-3.5 shrink-0 ${
        active ? 'text-primary' : 'text-amber-500'
      }`} />
      {editing ? (
        <Input
          autoFocus
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') commitRename()
            if (e.key === 'Escape') { setDraft(lesson.title); setEditing(false) }
            e.stopPropagation()
          }}
          onBlur={commitRename}
          onClick={(e) => e.stopPropagation()}
          className="h-6 text-sm"
        />
      ) : (
        <span className="flex-1 min-w-0 truncate text-sm">{lesson.title}</span>
      )}
      <span className="text-[10px] text-muted-foreground shrink-0 tabular-nums">
        {lesson.steps.length}
      </span>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-accent"
            onClick={(e) => e.stopPropagation()}
          >
            <MoreHorizontal className="w-3.5 h-3.5 text-muted-foreground" />
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end">
          <DropdownMenuItem onSelect={() => setEditing(true)}>
            Переименовать
          </DropdownMenuItem>
          <DropdownMenuItem
            onSelect={onRemove}
            className="text-rose-500 focus:text-rose-600"
          >
            <Trash2 className="w-3.5 h-3.5 mr-2" /> Удалить урок
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
    </div>
  )
}

function ModuleSection({
  module, activeLessonId, onSelectLesson,
  onRenameModule, onRemoveModule, onAddLesson,
  onRenameLesson, onRemoveLesson,
}: {
  module: LearnModule
  activeLessonId: number | null
  onSelectLesson: (id: number) => void
  onRenameModule: (title: string) => void
  onRemoveModule: () => void
  onAddLesson: () => void
  onRenameLesson: (lessonId: number, title: string) => void
  onRemoveLesson: (lessonId: number) => void
}) {
  const [expanded, setExpanded] = useState(true)
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(module.title)
  useEffect(() => setDraft(module.title), [module.title])

  const commitRename = () => {
    const next = draft.trim()
    if (next && next !== module.title) onRenameModule(next)
    setEditing(false)
  }

  return (
    <div>
      <div className="flex items-center gap-1 px-2 py-2 rounded-md
        bg-muted/40 hover:bg-muted/70 group">
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="p-0.5"
        >
          {expanded
            ? <ChevronDown className="w-3.5 h-3.5" />
            : <ChevronRight className="w-3.5 h-3.5" />}
        </button>
        {editing ? (
          <Input
            autoFocus
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') commitRename()
              if (e.key === 'Escape') { setDraft(module.title); setEditing(false) }
            }}
            onBlur={commitRename}
            className="h-6 text-sm font-semibold"
          />
        ) : (
          <button
            type="button"
            onClick={() => setEditing(true)}
            className="flex-1 min-w-0 truncate text-left text-sm font-semibold"
          >
            {module.title}
          </button>
        )}
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <button
              type="button"
              className="opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-accent"
            >
              <MoreHorizontal className="w-4 h-4 text-muted-foreground" />
            </button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => setEditing(true)}>
              Переименовать
            </DropdownMenuItem>
            <DropdownMenuItem onSelect={onAddLesson}>
              <Plus className="w-3.5 h-3.5 mr-2" /> Добавить урок
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={onRemoveModule}
              className="text-rose-500 focus:text-rose-600"
            >
              <Trash2 className="w-3.5 h-3.5 mr-2" /> Удалить модуль
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {expanded && (
        <div className="pl-2 mt-1 space-y-1">
          {module.lessons.map((l) => (
            <LessonRow
              key={l.id}
              lesson={l}
              active={l.id === activeLessonId}
              onSelect={() => onSelectLesson(l.id)}
              onRename={(t) => onRenameLesson(l.id, t)}
              onRemove={() => onRemoveLesson(l.id)}
            />
          ))}
          <button
            type="button"
            onClick={onAddLesson}
            className="ml-4 mt-1 px-3 py-1 text-xs text-emerald-600
              hover:bg-emerald-50 dark:hover:bg-emerald-950/30 rounded-md"
          >
            + Урок
          </button>
        </div>
      )}
    </div>
  )
}

// ─── Lesson page: stacked blocks with insert-between ─────────────────────

function AddBlockBar({
  onAdd,
}: { onAdd: () => void }) {
  return (
    <div className="relative py-2 group">
      <div className="absolute inset-x-4 top-1/2 h-px bg-border
        group-hover:bg-primary/50 transition-colors" />
      <div className="relative flex justify-center">
        <button
          type="button"
          onClick={onAdd}
          className="flex items-center gap-1.5 px-3 py-1 rounded-full
            border border-border bg-card text-sm text-muted-foreground
            hover:text-primary hover:border-primary transition-colors"
        >
          <Plus className="w-3.5 h-3.5" />
          Добавить блок
        </button>
      </div>
    </div>
  )
}

function LessonPage({
  lesson, onReload, onOpenPalette, onPreviewStep,
}: {
  lesson: LearnLesson
  onReload: () => Promise<void>
  onOpenPalette: (insertAfter: number | 'end') => void
  onPreviewStep: (step: LearnStep) => void
}) {
  const handleDeleteStep = async (stepId: number) => {
    if (!confirm('Удалить этот блок?')) return
    try {
      await learnApi.deleteStep(stepId)
      await onReload()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка')
    }
  }

  return (
    <div className="space-y-0">
      {lesson.steps.length === 0 ? (
        <div className="py-12 text-center space-y-4">
          <BookOpen className="w-10 h-10 mx-auto text-muted-foreground/40" />
          <div>
            <p className="font-medium">Урок пока пустой</p>
            <p className="text-sm text-muted-foreground">
              Добавьте первый блок: теорию, тест, Python-задачу или любой другой тип.
            </p>
          </div>
          <Button onClick={() => onOpenPalette('end')}>
            <Plus className="w-4 h-4 mr-1" /> Добавить первый блок
          </Button>
        </div>
      ) : (
        <>
          <AddBlockBar onAdd={() => onOpenPalette(0)} />
          {lesson.steps.map((step, idx) => {
            const entry = paletteEntryByStepType(
              step.step_type,
              (step.content as { mode?: string } | undefined)?.mode,
            )
            const Icon = entry?.icon
            return (
              <div key={step.id}>
                <div className="mb-2 px-1 flex items-center gap-2 text-xs
                  text-muted-foreground">
                  <span className="tabular-nums">#{idx + 1}</span>
                  {Icon && <Icon className="w-3 h-3" />}
                  {entry && <span>{entry.title}</span>}
                  <button
                    type="button"
                    onClick={() => onPreviewStep(step)}
                    className="ml-auto inline-flex items-center gap-1 hover:text-foreground"
                  >
                    <Eye className="w-3 h-3" />
                    Предпросмотр
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteStep(step.id)}
                    className="text-muted-foreground hover:text-rose-500"
                    title="Удалить блок"
                  >
                    <Trash2 className="w-3 h-3" />
                  </button>
                </div>
                <VisualStepEditor
                  step={step}
                  onSaved={onReload}
                  onDeleted={onReload}
                  onPreview={onPreviewStep}
                />
                <AddBlockBar onAdd={() => onOpenPalette(idx)} />
              </div>
            )
          })}
        </>
      )}
    </div>
  )
}

// ─── Root editor ─────────────────────────────────────────────────────────

interface EditorUI {
  settingsOpen: boolean
  mediaOpen: boolean
  previewStep: LearnStep | null
  addModuleOpen: boolean
  addLessonForModule: number | null
  paletteForInsert: { lessonId: number; afterIndex: number | 'end' } | null
  pendingStepType: { lessonId: number; afterIndex: number | 'end'; key: StepTypeKey } | null
  search: string
}

type UIAction =
  | { type: 'settings'; open: boolean }
  | { type: 'media'; open: boolean }
  | { type: 'preview'; step: LearnStep | null }
  | { type: 'add-module'; open: boolean }
  | { type: 'add-lesson'; moduleId: number | null }
  | { type: 'palette'; target: EditorUI['paletteForInsert'] }
  | { type: 'pending-step'; value: EditorUI['pendingStepType'] }
  | { type: 'search'; value: string }

const _uiInitial: EditorUI = {
  settingsOpen: false, mediaOpen: false, previewStep: null, addModuleOpen: false,
  addLessonForModule: null, paletteForInsert: null,
  pendingStepType: null, search: '',
}

function _uiReduce(state: EditorUI, action: UIAction): EditorUI {
  switch (action.type) {
    case 'settings': return { ...state, settingsOpen: action.open }
    case 'media': return { ...state, mediaOpen: action.open }
    case 'preview': return { ...state, previewStep: action.step }
    case 'add-module': return { ...state, addModuleOpen: action.open }
    case 'add-lesson': return { ...state, addLessonForModule: action.moduleId }
    case 'palette': return { ...state, paletteForInsert: action.target }
    case 'pending-step': return { ...state, pendingStepType: action.value }
    case 'search': return { ...state, search: action.value }
  }
}

function CourseEditor({ slug }: { slug: string }) {
  const [tree, setTree] = useState<CourseTree | null>(null)
  const [loading, setLoading] = useState(true)
  const [activeLessonId, setActiveLessonId] = useState<number | null>(null)
  const [ui, uiDispatch] = useReducer(_uiReduce, _uiInitial)
  const {
    settingsOpen, mediaOpen, previewStep, addModuleOpen, addLessonForModule,
    paletteForInsert, pendingStepType, search,
  } = ui

  const reload = async (preserveLesson = true) => {
    try {
      const next = await learnApi.authorCourseTree(slug)
      setTree(next)
      const allLessons = next.modules.flatMap((m) => m.lessons)
      if (preserveLesson && activeLessonId &&
          allLessons.some((l) => l.id === activeLessonId)) {
        return
      }
      setActiveLessonId(allLessons[0]?.id ?? null)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Нет доступа')
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { reload(false) }, [slug])

  const handleCreateModule = async (title: string, moduleSlug: string) => {
    if (!tree) return
    await learnApi.addModule(tree.course.id, {
      slug: moduleSlug, title,
      sort_order: (tree.modules.length + 1) * 10,
    })
    await reload()
  }

  const handleCreateLesson = async (title: string, lessonSlug: string) => {
    if (!addLessonForModule) return
    const mod = tree?.modules.find((m) => m.id === addLessonForModule)
    const result = await learnApi.addLesson(addLessonForModule, {
      slug: lessonSlug, title,
      sort_order: ((mod?.lessons.length ?? 0) + 1) * 10,
    }) as { id?: number }
    uiDispatch({ type: 'add-lesson', moduleId: null })
    await reload()
    if (typeof result.id === 'number') setActiveLessonId(result.id)
  }

  const handlePickStepType = (key: StepTypeKey) => {
    if (!paletteForInsert) return
    uiDispatch({
      type: 'pending-step',
      value: {
        lessonId: paletteForInsert.lessonId,
        afterIndex: paletteForInsert.afterIndex,
        key,
      },
    })
    uiDispatch({ type: 'palette', target: null })
  }

  const handleCreateStep = async (title: string, stepSlug: string) => {
    if (!pendingStepType) return
    const { lessonId, afterIndex, key } = pendingStepType
    const lesson = tree?.modules.flatMap((m) => m.lessons)
      .find((l) => l.id === lessonId)
    const def = _contentForPaletteKey(key)
    const existingSteps = lesson?.steps ?? []
    const sortOrder = afterIndex === 'end'
      ? ((existingSteps.length + 1) * 10)
      : Math.round(
          ((existingSteps[afterIndex]?.sort_order ?? (afterIndex + 1) * 10) +
           (existingSteps[afterIndex + 1]?.sort_order ?? (afterIndex + 2) * 10)) / 2,
        )
    await learnApi.addStep(lessonId, {
      slug: stepSlug, title, step_type: def.step_type,
      content: def.content,
      sort_order: sortOrder,
      xp_reward: 10, estimated_minutes: 10,
      is_graded: false, requires_mentor: false,
    })
    uiDispatch({ type: 'pending-step', value: null })
    await reload()
  }

  const handleDeleteLesson = async (lessonId: number) => {
    if (!confirm('Удалить урок вместе с блоками?')) return
    await learnApi.deleteLesson(lessonId)
    await reload(false)
  }

  const handleDeleteModule = async (moduleId: number) => {
    if (!confirm('Удалить модуль вместе со всем содержимым?')) return
    await learnApi.deleteModule(moduleId)
    await reload(false)
  }

  const handleRenameModule = async (id: number, title: string) => {
    await learnApi.patchModule(id, { title })
    await reload()
  }

  const handleRenameLesson = async (id: number, title: string) => {
    await learnApi.patchLesson(id, { title })
    await reload()
  }

  const handlePublishCourse = async () => {
    if (!tree) return
    await learnApi.patchCourse(tree.course.id, { status: 'published' })
    toast.success('Курс опубликован')
    await reload()
  }

  const filteredModules = useMemo(() => {
    if (!tree) return []
    const q = search.trim().toLowerCase()
    if (!q) return tree.modules
    return tree.modules
      .map((m) => ({
        ...m,
        lessons: m.lessons.filter((l) =>
          l.title.toLowerCase().includes(q) ||
          l.steps.some((s) => s.title.toLowerCase().includes(q)),
        ),
      }))
      .filter((m) => m.lessons.length > 0 ||
        m.title.toLowerCase().includes(q))
  }, [tree, search])

  const activeLesson = useMemo(() => {
    if (!tree) return null
    for (const m of tree.modules) {
      for (const l of m.lessons) {
        if (l.id === activeLessonId) return { lesson: l, module: m }
      }
    }
    return null
  }, [tree, activeLessonId])

  if (loading) return <Skeleton className="h-[600px]" />
  if (!tree) return null

  return (
    <div className="flex h-[calc(100vh-4rem)] bg-background">
      {/* ─── Sidebar ──────────────────────────── */}
      <aside className="w-80 shrink-0 border-r border-border bg-muted/20
        flex flex-col overflow-hidden">
        <div className="flex items-center justify-between px-4 py-3
          border-b border-border">
          <Link
            to="/admin/courses"
            className="flex items-center gap-2 text-sm font-semibold
              hover:text-primary min-w-0"
          >
            <CloudOff className="w-4 h-4 text-amber-500 shrink-0" />
            <span className="truncate">{tree.course.title}</span>
          </Link>
          <button
            type="button"
            onClick={() => uiDispatch({ type: 'media', open: true })}
            className="p-1.5 rounded hover:bg-accent"
            title="Библиотека медиа"
          >
            <ImageIcon className="w-4 h-4 text-muted-foreground" />
          </button>
          <Link
            to={`/admin/courses/${slug}/analytics`}
            className="p-1.5 rounded hover:bg-accent"
            title="Аналитика потока"
          >
            <BarChart3 className="w-4 h-4 text-muted-foreground" />
          </Link>
          <button
            type="button"
            onClick={() => uiDispatch({ type: 'settings', open: true })}
            className="p-1.5 rounded hover:bg-accent"
            title="Настройки курса"
          >
            <Settings className="w-4 h-4 text-muted-foreground" />
          </button>
        </div>

        <div className="px-3 py-2 flex items-center gap-2 border-b border-border">
          <div className="relative flex-1">
            <Search className="absolute left-2 top-1/2 -translate-y-1/2
              w-3.5 h-3.5 text-muted-foreground" />
            <Input
              placeholder="Поиск по урокам…"
              value={search}
              onChange={(e) => uiDispatch({ type: 'search', value: e.target.value })}
              className="pl-7 h-8 text-sm"
            />
          </div>
          <Cloud className="w-4 h-4 text-emerald-500" />
        </div>

        <div className="flex-1 overflow-y-auto px-2 py-3 space-y-2">
          {filteredModules.map((m) => (
            <ModuleSection
              key={m.id}
              module={m}
              activeLessonId={activeLessonId}
              onSelectLesson={setActiveLessonId}
              onRenameModule={(t) => handleRenameModule(m.id, t)}
              onRemoveModule={() => handleDeleteModule(m.id)}
              onAddLesson={() => uiDispatch({ type: 'add-lesson', moduleId: m.id })}
              onRenameLesson={handleRenameLesson}
              onRemoveLesson={handleDeleteLesson}
            />
          ))}
          {filteredModules.length === 0 && (
            <p className="text-center text-sm text-muted-foreground py-8">
              {search ? 'Ничего не найдено' : 'Нет модулей'}
            </p>
          )}
        </div>

        <div className="p-3 border-t border-border space-y-2">
          <Button
            variant="outline"
            className="w-full justify-center text-emerald-600 border-emerald-500/40
              hover:bg-emerald-50 dark:hover:bg-emerald-950/30"
            onClick={() => {
              const firstModule = tree.modules[0]
              if (firstModule) {
                uiDispatch({ type: 'add-lesson', moduleId: firstModule.id })
              } else {
                uiDispatch({ type: 'add-module', open: true })
              }
            }}
          >
            + Урок
          </Button>
          <Button
            className="w-full justify-center"
            onClick={() => uiDispatch({ type: 'add-module', open: true })}
          >
            + Модуль
          </Button>
          <div className="pt-2 border-t border-border space-y-1 text-sm">
            <div className="flex items-center gap-2 px-2 py-1.5 text-muted-foreground">
              <BookOpen className="w-3.5 h-3.5" />
              Завершение курса
            </div>
            <div className="flex items-center gap-2 px-2 py-1.5 text-muted-foreground">
              <Award className="w-3.5 h-3.5" />
              Выдача сертификата
            </div>
          </div>
        </div>
      </aside>

      {/* ─── Main lesson page ──────────────────── */}
      <main className="flex-1 flex flex-col overflow-hidden bg-background">
        {activeLesson ? (
          <>
            <header className="flex items-center gap-3 px-6 py-3
              border-b border-border bg-card">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <span>{activeLesson.module.title}</span>
                  <ChevronRight className="w-3 h-3" />
                  <span>Урок · {activeLesson.lesson.steps.length} блоков</span>
                </div>
                <h2 className="text-base font-semibold truncate">
                  {activeLesson.lesson.title}
                </h2>
              </div>
              <Button
                className="bg-emerald-600 hover:bg-emerald-700 text-white"
                onClick={handlePublishCourse}
              >
                <CheckCircle2 className="w-4 h-4 mr-1" />
                Опубликовать курс
              </Button>
              <Button
                variant="ghost" size="sm"
                className="text-rose-500 hover:text-rose-600
                  hover:bg-rose-50 dark:hover:bg-rose-950/30"
                onClick={() => handleDeleteLesson(activeLesson.lesson.id)}
              >
                <Trash2 className="w-4 h-4" />
              </Button>
            </header>
            <div className="flex-1 overflow-y-auto p-6">
              <div className="max-w-4xl mx-auto">
                <LessonPage
                  lesson={activeLesson.lesson}
                  onReload={() => reload()}
                  onOpenPalette={(afterIndex) => uiDispatch({
                    type: 'palette',
                    target: { lessonId: activeLesson.lesson.id, afterIndex },
                  })}
                  onPreviewStep={(s) => uiDispatch({ type: 'preview', step: s })}
                />
              </div>
            </div>
          </>
        ) : (
          <div className="flex-1 flex items-center justify-center
            text-muted-foreground">
            <div className="text-center space-y-3 max-w-md">
              <BookOpen className="w-12 h-12 mx-auto opacity-40" />
              <p className="font-medium">Выберите урок слева</p>
              <p className="text-sm">
                Или создайте новый модуль и урок — урок может содержать
                любое количество блоков разного типа: теория, тесты, задачи,
                notebook, видео и другое.
              </p>
            </div>
          </div>
        )}
      </main>

      {/* ─── Modals ─────────────────────────────── */}
      <AddDialog
        open={addModuleOpen}
        onOpenChange={(v) => uiDispatch({ type: 'add-module', open: v })}
        title="Новый модуль"
        onSubmit={handleCreateModule}
      />
      <AddDialog
        open={addLessonForModule !== null}
        onOpenChange={(v) => {
          if (!v) uiDispatch({ type: 'add-lesson', moduleId: null })
        }}
        title="Новый урок"
        onSubmit={handleCreateLesson}
      />
      <StepTypePalette
        open={paletteForInsert !== null && pendingStepType === null}
        onOpenChange={(v) => { if (!v) uiDispatch({ type: 'palette', target: null }) }}
        onPick={handlePickStepType}
      />
      <AddDialog
        open={pendingStepType !== null}
        onOpenChange={(v) => {
          if (!v) uiDispatch({ type: 'pending-step', value: null })
        }}
        title={pendingStepType
          ? `Новый блок: ${_defaultBlockTitle(pendingStepType.key)}`
          : 'Новый блок'}
        titleLabel="Название блока"
        onSubmit={handleCreateStep}
      />
      <StepPreviewDrawer
        step={previewStep}
        open={previewStep !== null}
        onOpenChange={(v) => { if (!v) uiDispatch({ type: 'preview', step: null }) }}
      />
      {settingsOpen && (
        <CourseSettingsPanel
          tree={tree}
          onClose={() => uiDispatch({ type: 'settings', open: false })}
          onSaved={() => reload()}
        />
      )}
      <MediaLibrary
        slug={slug}
        open={mediaOpen}
        onClose={() => uiDispatch({ type: 'media', open: false })}
        onInsert={(item) => {
          navigator.clipboard.writeText(`![${item.alt ?? item.filename}](${item.url})`)
          toast.success('Markdown-ссылка скопирована')
        }}
      />
    </div>
  )
}

export default function CourseBuilder() {
  const { slug } = useParams()
  if (!slug) {
    return (
      <div className="p-6">
        <Link
          to="/admin/courses"
          className="inline-flex items-center gap-1 text-sm text-muted-foreground
            hover:text-foreground"
        >
          <ChevronLeft className="w-3 h-3" /> К списку курсов
        </Link>
        <p className="text-muted-foreground mt-4">
          Откройте курс из списка в админ-панели.
        </p>
      </div>
    )
  }
  return <CourseEditor slug={slug} />
}
