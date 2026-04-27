import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router-dom'
import {
  learnApi, type CourseTree, type LearnLesson, type LearnStep,
} from '@/src/lib/learnApi'
import { Button } from '@/src/components/ui/button'
import { Skeleton } from '@/src/components/ui/skeleton'
import { Badge } from '@/src/components/ui/badge'
import {
  Bookmark, Check, CheckCheck, ChevronDown, ChevronLeft, ChevronRight,
  Lock, Menu, PanelLeftClose, PanelLeftOpen, RotateCcw,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from '@/src/lib/utils'
import BlockStep from '@/src/components/learn/BlockStep'
import VideoStep from '@/src/components/learn/VideoStep'
import QuizStep from '@/src/components/learn/QuizStep'
import TableStep from '@/src/components/learn/TableStep'
import PythonStep from '@/src/components/learn/PythonStep'
import SqlStep from '@/src/components/learn/SqlStep'
import CodeSnippetStep from '@/src/components/learn/CodeSnippetStep'
import NotebookStep from '@/src/components/learn/NotebookStep'
import ProjectStep from '@/src/components/learn/ProjectStep'
import GitTaskStep from '@/src/components/learn/GitTaskStep'
import SelectionPopover from '@/src/components/learn/SelectionPopover'
import NotesDrawer from '@/src/components/learn/NotesDrawer'
import { useExplainDialog } from '@/src/components/learn/ExplainDialog'
import { preloadMonaco } from '@/src/components/learn/InlineCodeEditor'

function flattenSteps(tree: CourseTree): LearnStep[] {
  const out: LearnStep[] = []
  for (const m of tree.modules) for (const l of m.lessons) for (const s of l.steps) out.push(s)
  return out
}

function StepRenderer({
  step, onComplete, completing,
}: {
  step: LearnStep
  onComplete: () => void
  completing: boolean
}) {
  if (step.step_type === 'block') {
    return <BlockStep step={step} onComplete={onComplete} />
  }
  if (step.step_type === 'video') {
    return <VideoStep step={step} onComplete={onComplete} completing={completing} />
  }
  if (step.step_type === 'quiz') {
    return <QuizStep step={step} onComplete={onComplete} />
  }
  if (step.step_type === 'table') {
    return <TableStep step={step} />
  }
  if (step.step_type === 'code_snippet') {
    return <CodeSnippetStep step={step} />
  }
  if (step.step_type === 'python') {
    return <PythonStep step={step} onComplete={onComplete} />
  }
  if (step.step_type === 'sql') {
    return <SqlStep step={step} onComplete={onComplete} />
  }
  if (step.step_type === 'notebook') {
    return <NotebookStep step={step} onComplete={onComplete} />
  }
  if (step.step_type === 'project') {
    return <ProjectStep step={step} onComplete={onComplete} />
  }
  if (step.step_type === 'git_task') {
    const content = (step.content ?? {}) as { instructions?: string | null }
    return (
      <GitTaskStep stepId={step.id} instructions={content.instructions ?? null} />
    )
  }
  return <p className="text-muted-foreground">Этот тип шага пока не поддерживается.</p>
}

function lessonProgress(lesson: LearnLesson): { done: number; total: number; allDone: boolean } {
  const total = lesson.steps.length
  const done = lesson.steps.filter((s) => s.progress?.state === 'completed').length
  return { done, total, allDone: total > 0 && done === total }
}

function LessonNode({
  lesson,
  expanded,
  onToggle,
  activeStepId,
  onSelectStep,
  onRetake,
}: {
  lesson: LearnLesson
  expanded: boolean
  onToggle: () => void
  activeStepId: number | null
  onSelectStep: (id: number) => void
  onRetake: (lesson: LearnLesson) => void
}) {
  const { done, total, allDone } = lessonProgress(lesson)
  const inside = lesson.steps.some((s) => s.id === activeStepId)

  return (
    <div>
      <button
        onClick={onToggle}
        className={cn(
          'w-full group text-left flex items-start gap-2 px-4 py-2.5 rounded-md',
          'hover:bg-accent transition-colors',
          inside && 'bg-accent',
        )}
      >
        <ChevronDown
          className={cn(
            'w-4 h-4 mt-1 shrink-0 text-muted-foreground transition-transform',
            expanded ? 'rotate-0' : '-rotate-90',
          )}
        />
        <span className="flex-1 text-[15px] leading-snug">{lesson.title}</span>
        {allDone ? (
          <div className="relative flex items-center gap-1 shrink-0 mt-0.5">
            <button
              onClick={(e) => {
                e.stopPropagation()
                onRetake(lesson)
              }}
              className={cn(
                'opacity-0 group-hover:opacity-100 transition-opacity',
                'p-1 rounded hover:bg-accent',
              )}
              title="Пройти тему заново"
            >
              <RotateCcw className="w-3.5 h-3.5 text-muted-foreground" />
            </button>
            <span className="text-xs text-muted-foreground tabular-nums">
              {done}/{total}
            </span>
          </div>
        ) : total > 0 ? (
          <span className="text-xs text-muted-foreground shrink-0 mt-0.5 tabular-nums">
            {done}/{total}
          </span>
        ) : null}
      </button>
      {expanded && (
        <div className="ml-6 mb-1 border-l border-border">
          {lesson.steps.map((s) => {
            const isActive = s.id === activeStepId
            const isDone = s.progress?.state === 'completed'
            return (
              <button
                key={s.id}
                onClick={() => onSelectStep(s.id)}
                className={cn(
                  'w-full text-left flex items-center gap-2 pl-4 pr-3 py-2 text-sm',
                  'hover:bg-accent transition-colors border-l-2 -ml-[1px]',
                  isActive
                    ? 'border-l-primary text-foreground'
                    : 'border-l-transparent text-muted-foreground',
                )}
              >
                <span className="flex-1 truncate">{s.title}</span>
                {isDone && (
                  <CheckCheck className="w-4 h-4 text-sky-400 shrink-0" />
                )}
              </button>
            )
          })}
        </div>
      )}
    </div>
  )
}

function CollapsedRail({ tree, onExpand }: { tree: CourseTree; onExpand: () => void }) {
  const total = tree.modules.reduce(
    (n, m) => n + m.lessons.reduce((k, l) => k + l.steps.length, 0), 0,
  )
  const done = tree.modules.reduce(
    (n, m) => n + m.lessons.reduce(
      (k, l) => k + l.steps.filter((s) => s.progress?.state === 'completed').length, 0,
    ), 0,
  )
  const pct = total > 0 ? Math.round((done / total) * 100) : 0
  return (
    <aside className="hidden lg:flex flex-col w-14 shrink-0 border-r border-border bg-card py-4 items-center gap-4">
      <button
        onClick={onExpand}
        className="p-2 rounded hover:bg-accent text-muted-foreground hover:text-foreground"
        title="Развернуть содержание"
      >
        <PanelLeftOpen className="w-5 h-5" />
      </button>
      <div
        className="text-[10px] tabular-nums text-muted-foreground writing-vertical"
        style={{ writingMode: 'vertical-rl' }}
      >
        {done}/{total} · {pct}%
      </div>
    </aside>
  )
}

function SidebarToc({
  tree,
  activeStepId,
  expanded,
  setExpanded,
  onSelectStep,
  onRetakeLesson,
  onCollapse,
  className,
}: {
  tree: CourseTree
  activeStepId: number | null
  expanded: Set<number>
  setExpanded: (next: Set<number>) => void
  onSelectStep: (id: number) => void
  onRetakeLesson: (lesson: LearnLesson) => void
  onCollapse: () => void
  className?: string
}) {
  const toggle = (lessonId: number) => {
    const next = new Set(expanded)
    if (next.has(lessonId)) next.delete(lessonId)
    else next.add(lessonId)
    setExpanded(next)
  }

  return (
    <aside className={cn('hidden lg:flex flex-col w-[22rem] shrink-0 border-r border-border bg-card overflow-y-auto', className)}>
      <div className="px-6 pt-6 pb-4 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <Link
            to="/learn"
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <ChevronLeft className="w-3 h-3" /> К каталогу
          </Link>
          <h1 className="text-2xl font-bold leading-tight mt-2">{tree.course.title}</h1>
        </div>
        <button
          onClick={onCollapse}
          className="shrink-0 p-1.5 rounded text-muted-foreground hover:text-foreground hover:bg-accent"
          title="Свернуть содержание"
        >
          <PanelLeftClose className="w-4 h-4" />
        </button>
      </div>
      <nav className="px-3 pb-8">
        {tree.modules.map((m, mIdx) => (
          <div key={m.id} className="mb-5">
            <div className="px-4 pt-2 pb-3 text-[11px] uppercase tracking-wider text-muted-foreground">
              Модуль {mIdx + 1}
            </div>
            <div className="space-y-0.5">
              {m.lessons.map((l) => (
                <LessonNode
                  key={l.id}
                  lesson={l}
                  expanded={expanded.has(l.id)}
                  onToggle={() => toggle(l.id)}
                  activeStepId={activeStepId}
                  onSelectStep={onSelectStep}
                  onRetake={onRetakeLesson}
                />
              ))}
            </div>
          </div>
        ))}
      </nav>
    </aside>
  )
}

function CourseIntroScreen({
  tree, onEnroll, onUpgrade, onLogin,
}: {
  tree: CourseTree
  onEnroll: () => void
  onUpgrade: () => void
  onLogin: () => void
}) {
  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
      <Badge>{tree.course.difficulty}</Badge>
      <h1 className="text-3xl font-bold">{tree.course.title}</h1>
      {tree.course.subtitle && (
        <p className="text-lg text-muted-foreground">{tree.course.subtitle}</p>
      )}
      {tree.course.description && (
        <p className="text-sm text-muted-foreground whitespace-pre-wrap">
          {tree.course.description}
        </p>
      )}
      <div className="text-sm text-muted-foreground">
        {tree.course.modules_count} модулей · {tree.course.steps_count} шагов ·
        {' '}~{tree.course.duration_hours} часов
      </div>
      {!tree.authenticated ? (
        <Button onClick={onLogin}>Войти, чтобы начать</Button>
      ) : !tree.has_access ? (
        <div className="space-y-3">
          <div className="flex items-center gap-2 p-4 rounded border bg-card">
            <Lock className="w-4 h-4" />
            <span className="text-sm">Курс входит в Pro-подписку.</span>
          </div>
          <Button onClick={onUpgrade}>Перейти на Pro</Button>
        </div>
      ) : (
        <Button size="lg" onClick={onEnroll}>Записаться на курс</Button>
      )}
    </div>
  )
}

function StepFooter({
  step, onNext, onPrev, hasNext, hasPrev, completing,
}: {
  step: LearnStep
  onNext: () => void
  onPrev: () => void
  hasNext: boolean
  hasPrev: boolean
  completing: boolean
}) {
  const autoCompleteTypes = ['reading', 'video']
  const showComplete = !autoCompleteTypes.includes(step.step_type) &&
    step.progress?.state !== 'completed'
  return (
    <div className="mt-8 lg:mt-10 pt-4 lg:pt-6 border-t border-border flex items-center justify-between gap-2">
      <Button
        variant="ghost"
        onClick={onPrev}
        disabled={!hasPrev}
        className="text-muted-foreground px-2 lg:px-4"
      >
        <ChevronLeft className="w-4 h-4 shrink-0" />
        <span className="hidden sm:inline ml-1">Предыдущий</span>
      </Button>
      <div className="flex items-center gap-2">
        {showComplete && (
          <Button variant="outline" size="sm" onClick={onNext} disabled={completing}>
            <Check className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline ml-1">Отметить пройденным</span>
          </Button>
        )}
        <Button size="sm" onClick={onNext} disabled={!hasNext && step.progress?.state !== 'completed'}>
          <span className="hidden sm:inline mr-1">Следующий</span>
          <ChevronRight className="w-4 h-4 shrink-0" />
        </Button>
      </div>
    </div>
  )
}

function _initialExpanded(tree: CourseTree, activeId: number | null): Set<number> {
  const out = new Set<number>()
  for (const m of tree.modules) {
    for (const l of m.lessons) {
      if (activeId && l.steps.some((s) => s.id === activeId)) out.add(l.id)
    }
  }
  if (out.size === 0 && tree.modules[0]?.lessons[0]) {
    out.add(tree.modules[0].lessons[0].id)
  }
  return out
}

interface CourseState {
  tree: CourseTree | null
  loading: boolean
  activeStepId: number | null
  expanded: Set<number>
  tocCollapsed: boolean
}

type CourseAction =
  | { type: 'loaded'; tree: CourseTree }
  | { type: 'load-failed' }
  | { type: 'select'; stepId: number }
  | { type: 'toggle-lesson'; lessonId: number }
  | { type: 'set-expanded'; expanded: Set<number> }
  | { type: 'toggle-toc' }

const _TOC_KEY = 'lms_toc_collapsed'

function _readTocCollapsed(): boolean {
  try { return localStorage.getItem(_TOC_KEY) === '1' } catch { return false }
}
function _writeTocCollapsed(v: boolean): void {
  try { localStorage.setItem(_TOC_KEY, v ? '1' : '0') } catch { /* noop */ }
}

function _reduceCourse(state: CourseState, action: CourseAction): CourseState {
  if (action.type === 'loaded') {
    const activeStepId = state.activeStepId ?? action.tree.next_step_id ?? null
    const expanded = state.expanded.size === 0
      ? _initialExpanded(action.tree, action.tree.next_step_id)
      : state.expanded
    return { ...state, tree: action.tree, loading: false, activeStepId, expanded }
  }
  if (action.type === 'load-failed') return { ...state, loading: false }
  if (action.type === 'select') return { ...state, activeStepId: action.stepId }
  if (action.type === 'set-expanded') return { ...state, expanded: action.expanded }
  if (action.type === 'toggle-toc') {
    const next = !state.tocCollapsed
    _writeTocCollapsed(next)
    return { ...state, tocCollapsed: next }
  }
  if (action.type === 'toggle-lesson') {
    const next = new Set(state.expanded)
    if (next.has(action.lessonId)) next.delete(action.lessonId)
    else next.add(action.lessonId)
    return { ...state, expanded: next }
  }
  return state
}

const _initialState: CourseState = {
  tree: null, loading: true, activeStepId: null,
  expanded: new Set<number>(), tocCollapsed: _readTocCollapsed(),
}

export default function LearnCourse() {
  const { slug } = useParams()
  const navigate = useNavigate()
  const [state, dispatch] = useReducer(_reduceCourse, _initialState)
  const { tree, loading, activeStepId, expanded, tocCollapsed } = state
  const [completing, setCompleting] = useState(false)
  const [mobileTocOpen, setMobileTocOpen] = useState(false)
  const [notesOpen, setNotesOpen] = useState(false)
  const [notesRefreshKey, setNotesRefreshKey] = useState(0)
  const contentRef = useRef<HTMLElement | null>(null)
  const { controller: explain, element: explainEl } = useExplainDialog()

  const reload = useCallback(async () => {
    if (!slug) return
    try {
      const t = await learnApi.courseDetail(slug)
      dispatch({ type: 'loaded', tree: t })
    } catch (e) {
      dispatch({ type: 'load-failed' })
      toast.error(e instanceof Error ? e.message : 'Не удалось загрузить курс')
    }
  }, [slug])

  useEffect(() => { reload() }, [reload])
  useEffect(() => { preloadMonaco() }, [])

  const steps = useMemo(() => (tree ? flattenSteps(tree) : []), [tree])
  const activeStep = useMemo(
    () => steps.find((s) => s.id === activeStepId) ?? null,
    [steps, activeStepId],
  )
  const activeIdx = useMemo(
    () => steps.findIndex((s) => s.id === activeStepId),
    [steps, activeStepId],
  )

  const enroll = async () => {
    if (!slug) return
    try {
      await learnApi.enroll(slug)
      toast.success('Вы записаны на курс')
      await reload()
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Не удалось записаться'
      if (msg.includes('pro_required')) {
        toast.error('Нужна Pro-подписка')
        navigate('/upgrade')
        return
      }
      toast.error(msg)
    }
  }

  const goNext = async () => {
    if (!activeStep) return
    setCompleting(true)
    try {
      if (activeStep.progress?.state !== 'completed') {
        const result = await learnApi.saveProgress(activeStep.id, { state: 'completed' })
        if (result.xp_gain > 0) toast.success(`+${result.xp_gain} XP`)
        if (result.certificate_code) {
          toast.success('Курс завершён! Сертификат выдан.')
        }
        await reload()
      }
      const next = steps[activeIdx + 1]
      if (next) dispatch({ type: 'select', stepId: next.id })
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Ошибка сохранения')
    } finally {
      setCompleting(false)
    }
  }

  const goPrev = () => {
    const prev = steps[activeIdx - 1]
    if (prev) dispatch({ type: 'select', stepId: prev.id })
  }

  const retakeLesson = (lesson: LearnLesson) => {
    if (lesson.steps.length > 0) {
      dispatch({ type: 'select', stepId: lesson.steps[0].id })
    }
    toast.info('Режим повторного прохождения: прогресс не сбрасывается, шаги можно пересдать')
  }

  const saveSelectionAsNote = async (text: string, context: string | null) => {
    if (!activeStepId) return
    try {
      await learnApi.addNote(activeStepId, text, context)
      setNotesRefreshKey((k) => k + 1)
      toast.success('Сохранено в заметки')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Не удалось сохранить')
    }
  }

  const askAI = (text: string, context: string | null) => {
    if (!activeStepId) return
    explain.open(activeStepId, text, context)
  }

  if (loading) {
    return (
      <div className="p-6 space-y-4">
        <Skeleton className="h-10 w-80" />
        <Skeleton className="h-[400px]" />
      </div>
    )
  }
  if (!tree) return null

  if (!tree.enrollment_id) {
    return (
      <CourseIntroScreen
        tree={tree}
        onEnroll={enroll}
        onUpgrade={() => navigate('/upgrade')}
        onLogin={() => navigate('/login')}
      />
    )
  }

  return (
    <div
      className={cn(
        'flex bg-background text-foreground',
        // Break out of Layout's main p-4/p-6/pb-20 so the course TOC sits
        // flush against the app sidebar with no gap.
        '-m-4 md:-m-6 -mb-20 lg:-mb-6 min-h-[calc(100vh-4rem)]',
      )}
    >
      {/* Desktop sidebar */}
      {tocCollapsed ? (
        <CollapsedRail
          tree={tree}
          onExpand={() => dispatch({ type: 'toggle-toc' })}
        />
      ) : (
        <SidebarToc
          tree={tree}
          activeStepId={activeStepId}
          expanded={expanded}
          setExpanded={(next) => dispatch({ type: 'set-expanded', expanded: next })}
          onSelectStep={(id) => dispatch({ type: 'select', stepId: id })}
          onRetakeLesson={retakeLesson}
          onCollapse={() => dispatch({ type: 'toggle-toc' })}
        />
      )}

      {/* Mobile TOC overlay */}
      {mobileTocOpen && (
        <>
          <div
            role="button"
            tabIndex={0}
            className="fixed inset-0 bg-black/40 z-[60] lg:hidden"
            onClick={() => setMobileTocOpen(false)}
            onKeyDown={(e) => e.key === 'Escape' && setMobileTocOpen(false)}
          />
          <div className="fixed left-0 top-0 bottom-0 w-80 max-w-[85vw] z-[70] lg:hidden overflow-y-auto bg-card">
            <SidebarToc
              tree={tree}
              activeStepId={activeStepId}
              expanded={expanded}
              setExpanded={(next) => dispatch({ type: 'set-expanded', expanded: next })}
              onSelectStep={(id) => { dispatch({ type: 'select', stepId: id }); setMobileTocOpen(false) }}
              onRetakeLesson={retakeLesson}
              onCollapse={() => setMobileTocOpen(false)}
              className="flex flex-col w-full"
            />
          </div>
        </>
      )}

      <main className="flex-1 overflow-y-auto relative min-w-0">
        {/* Mobile sticky header */}
        <div className="lg:hidden sticky top-0 z-20 bg-card/95 backdrop-blur-sm border-b border-border">
          <div className="flex items-center gap-2 px-3 py-2.5">
            <button
              onClick={() => setMobileTocOpen(true)}
              className="p-2 rounded-md hover:bg-accent text-muted-foreground shrink-0"
              title="Список уроков"
            >
              <Menu className="w-5 h-5" />
            </button>
            <span className="flex-1 text-sm font-medium truncate">
              {activeStep?.title ?? tree.course.title}
            </span>
            {steps.length > 0 && (
              <span className="text-xs text-muted-foreground shrink-0">
                {activeIdx + 1}/{steps.length}
              </span>
            )}
            <button
              onClick={() => setNotesOpen(true)}
              className="p-2 rounded-md hover:bg-accent text-muted-foreground shrink-0"
              title="Заметки"
            >
              <Bookmark className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Desktop notes button */}
        <button
          onClick={() => setNotesOpen(true)}
          title="Мои заметки"
          className={cn(
            'hidden lg:flex fixed right-4 top-20 z-30 p-2.5 rounded-full border border-border',
            'bg-card hover:bg-accent text-foreground shadow-lg',
          )}
        >
          <Bookmark className="w-4 h-4" />
        </button>

        {activeStep ? (
          <article
            ref={contentRef}
            className={cn(
              'mx-auto px-4 lg:px-10 pt-6 pb-28 lg:py-14',
              // Notebook/Python/SQL runners need room; narrow the prose for
              // reading/quizzes to keep a comfortable text measure.
              ['notebook', 'python', 'sql', 'table'].includes(activeStep.step_type)
                ? 'max-w-[1200px]'
                : 'max-w-[720px]',
            )}
          >
            <div className="flex items-center gap-2 mb-4">
              <Badge variant="outline" className="text-[10px] uppercase tracking-wider">
                {activeStep.step_type}
              </Badge>
              <span className="text-xs text-muted-foreground">
                ~{activeStep.estimated_minutes} мин · +{activeStep.xp_reward} XP
              </span>
            </div>
            <h1 className="text-[22px] lg:text-[32px] font-bold leading-tight tracking-tight mb-4 lg:mb-6">
              {activeStep.title}
            </h1>
            <div className="prose-practicum space-y-4">
              <StepRenderer
                step={activeStep}
                onComplete={() => { reload() }}
                completing={completing}
              />
            </div>
            <StepFooter
              step={activeStep}
              onNext={goNext}
              onPrev={goPrev}
              hasNext={activeIdx < steps.length - 1}
              hasPrev={activeIdx > 0}
              completing={completing}
            />
          </article>
        ) : (
          <div className="p-10 flex flex-col items-center gap-4 text-muted-foreground">
            <span className="hidden lg:block">Выберите шаг слева, чтобы начать.</span>
            <button
              onClick={() => setMobileTocOpen(true)}
              className="lg:hidden flex items-center gap-2 px-4 py-2 rounded-lg border border-border hover:bg-accent text-foreground text-sm"
            >
              <Menu className="w-4 h-4" /> Открыть список уроков
            </button>
          </div>
        )}
      </main>
      <SelectionPopover
        containerRef={contentRef}
        onSaveNote={saveSelectionAsNote}
        onAskAI={askAI}
      />
      <NotesDrawer
        open={notesOpen}
        onClose={() => setNotesOpen(false)}
        courseId={tree.course.id}
        refreshKey={notesRefreshKey}
        onSelectStep={(id) => dispatch({ type: 'select', stepId: id })}
      />
      {explainEl}
    </div>
  )
}
