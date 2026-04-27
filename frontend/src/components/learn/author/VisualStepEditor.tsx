import { useEffect, useReducer, useRef, useState } from 'react'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/src/components/ui/dropdown-menu'
import {
  Eye, Trash2, ChevronDown, ChevronRight, Save, MoreVertical, Loader2,
} from 'lucide-react'
import { learnApi, type LearnStep } from '@/src/lib/learnApi'
import { toast } from 'sonner'
import BlockContentEditor from './step-editors/BlockContentEditor'
import QuizSingleEditor from './step-editors/QuizSingleEditor'
import QuizMultiEditor from './step-editors/QuizMultiEditor'
import QuizTextEditor from './step-editors/QuizTextEditor'
import QuizMatchEditor from './step-editors/QuizMatchEditor'
import TableContentEditor from './step-editors/TableContentEditor'
import PythonContentEditor from './step-editors/PythonContentEditor'
import SqlContentEditor from './step-editors/SqlContentEditor'
import NotebookContentEditor from './step-editors/NotebookContentEditor'
import VideoContentEditor from './step-editors/VideoContentEditor'
import ProjectContentEditor from './step-editors/ProjectContentEditor'
import CodeSnippetContentEditor from './step-editors/CodeSnippetContentEditor'
import GitTaskContentEditor from './step-editors/GitTaskContentEditor'
import StepVersionsTab from './StepVersionsTab'
import InlineCodeEditor from '@/src/components/learn/InlineCodeEditor'
import { paletteEntryByStepType } from './StepTypePalette'
import type {
  BlockContent, CodeSnippetContent, GitTaskContent, NotebookContent,
  ProjectContent, PythonContent, QuizContent, QuizMatchContent, QuizMultiContent,
  QuizSingleContent, QuizTextContent, SqlContent, TableContent, VideoContent,
} from './stepRegistry'

interface Props {
  step: LearnStep
  onSaved: () => void
  onDeleted: () => void
  onPreview: (step: LearnStep) => void
  handleProps?: {
    draggable: boolean
    onDragStart: (e: React.DragEvent<HTMLElement>) => void
    onDragEnd: () => void
  }
}

type GenericContent = Record<string, unknown>

function _renderEditor(
  step: LearnStep,
  content: GenericContent,
  onChange: (next: GenericContent) => void,
): React.ReactNode {
  if (step.step_type === 'block') {
    return <BlockContentEditor
      value={content as unknown as BlockContent}
      onChange={(v) => onChange(v as unknown as GenericContent)}
    />
  }
  if (step.step_type === 'quiz') {
    const mode = (content as QuizContent).mode ?? 'single'
    if (mode === 'multi') {
      return <QuizMultiEditor
        value={content as unknown as QuizMultiContent}
        onChange={(v) => onChange(v as unknown as GenericContent)}
      />
    }
    if (mode === 'text') {
      return <QuizTextEditor
        value={content as unknown as QuizTextContent}
        onChange={(v) => onChange(v as unknown as GenericContent)}
      />
    }
    if (mode === 'match') {
      return <QuizMatchEditor
        value={content as unknown as QuizMatchContent}
        onChange={(v) => onChange(v as unknown as GenericContent)}
      />
    }
    return <QuizSingleEditor
      value={content as unknown as QuizSingleContent}
      onChange={(v) => onChange(v as unknown as GenericContent)}
    />
  }
  if (step.step_type === 'table') {
    return <TableContentEditor
      value={content as unknown as TableContent}
      onChange={(v) => onChange(v as unknown as GenericContent)}
    />
  }
  if (step.step_type === 'python') {
    return <PythonContentEditor
      value={content as unknown as PythonContent}
      onChange={(v) => onChange(v as unknown as GenericContent)}
    />
  }
  if (step.step_type === 'sql') {
    return <SqlContentEditor
      value={content as unknown as SqlContent}
      onChange={(v) => onChange(v as unknown as GenericContent)}
    />
  }
  if (step.step_type === 'notebook') {
    return <NotebookContentEditor
      value={content as unknown as NotebookContent}
      onChange={(v) => onChange(v as unknown as GenericContent)}
    />
  }
  if (step.step_type === 'video') {
    return <VideoContentEditor
      value={content as unknown as VideoContent}
      onChange={(v) => onChange(v as unknown as GenericContent)}
    />
  }
  if (step.step_type === 'project') {
    return <ProjectContentEditor
      value={content as unknown as ProjectContent}
      onChange={(v) => onChange(v as unknown as GenericContent)}
    />
  }
  if (step.step_type === 'code_snippet') {
    return <CodeSnippetContentEditor
      value={content as unknown as CodeSnippetContent}
      onChange={(v) => onChange(v as unknown as GenericContent)}
    />
  }
  if (step.step_type === 'git_task') {
    return <GitTaskContentEditor
      value={content as unknown as GitTaskContent}
      onChange={(v) => onChange(v as unknown as GenericContent)}
    />
  }
  return <p className="text-muted-foreground">Неизвестный тип шага.</p>
}

interface FormState {
  expanded: boolean
  title: string
  content: GenericContent
  xp: number
  minutes: number
  isGraded: boolean
  requiresMentor: boolean
  savedAt: Date | null
  saving: boolean
}

type FormAction =
  | { type: 'hydrate'; step: LearnStep }
  | { type: 'toggle-expanded' }
  | { type: 'title'; value: string }
  | { type: 'content'; value: GenericContent }
  | { type: 'xp'; value: number }
  | { type: 'minutes'; value: number }
  | { type: 'graded'; value: boolean }
  | { type: 'mentor'; value: boolean }
  | { type: 'saving'; value: boolean }
  | { type: 'saved-ok' }

function _initForm(step: LearnStep): FormState {
  return {
    expanded: false,
    title: step.title,
    content: (step.content ?? {}) as GenericContent,
    xp: step.xp_reward,
    minutes: step.estimated_minutes,
    isGraded: step.is_graded,
    requiresMentor: step.requires_mentor,
    savedAt: null,
    saving: false,
  }
}

function _reduceForm(state: FormState, action: FormAction): FormState {
  switch (action.type) {
    case 'hydrate': return _initForm(action.step)
    case 'toggle-expanded': return { ...state, expanded: !state.expanded }
    case 'title': return { ...state, title: action.value }
    case 'content': return { ...state, content: action.value }
    case 'xp': return { ...state, xp: action.value }
    case 'minutes': return { ...state, minutes: action.value }
    case 'graded': return { ...state, isGraded: action.value }
    case 'mentor': return { ...state, requiresMentor: action.value }
    case 'saving': return { ...state, saving: action.value }
    case 'saved-ok': return { ...state, saving: false, savedAt: new Date() }
  }
}

export default function VisualStepEditor({
  step, onSaved, onDeleted, onPreview, handleProps,
}: Props) {
  const [form, dispatch] = useReducer(_reduceForm, step, _initForm)
  const dirtyRef = useRef(false)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    dispatch({ type: 'hydrate', step })
    dirtyRef.current = false
  }, [step.id])

  const doSave = async (silent = true) => {
    dispatch({ type: 'saving', value: true })
    try {
      await learnApi.patchStep(step.id, {
        title: form.title,
        content: form.content,
        xp_reward: form.xp,
        estimated_minutes: form.minutes,
        is_graded: form.isGraded,
        requires_mentor: form.requiresMentor,
      })
      dispatch({ type: 'saved-ok' })
      dirtyRef.current = false
      if (!silent) toast.success('Шаг сохранён')
      onSaved()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Не удалось сохранить')
      dispatch({ type: 'saving', value: false })
    }
  }

  useEffect(() => {
    dirtyRef.current = true
    if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(() => {
      if (dirtyRef.current) doSave(true)
    }, 1200)
    return () => {
      if (saveTimerRef.current) clearTimeout(saveTimerRef.current)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [form.title, form.content, form.xp, form.minutes, form.isGraded, form.requiresMentor])

  const entry = paletteEntryByStepType(
    step.step_type, (form.content as QuizContent)?.mode,
  )
  const { expanded, title, content, xp, minutes, isGraded, requiresMentor, saving, savedAt } = form

  const remove = async () => {
    if (!confirm(`Удалить шаг «${step.title}»?`)) return
    try {
      await learnApi.deleteStep(step.id)
      toast.success('Шаг удалён')
      onDeleted()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Не удалось удалить')
    }
  }

  const previewStep: LearnStep = {
    ...step,
    title, content, xp_reward: xp, estimated_minutes: minutes,
    is_graded: isGraded, requires_mentor: requiresMentor,
  }

  return (
    <div className="rounded-lg border border-border bg-card overflow-hidden">
      <header className="flex items-center gap-2 px-3 py-2 bg-muted/40 border-b border-border">
        {handleProps && (
          <span
            draggable={handleProps.draggable}
            onDragStart={handleProps.onDragStart}
            onDragEnd={handleProps.onDragEnd}
            className="cursor-grab active:cursor-grabbing text-muted-foreground
              hover:text-foreground p-1 rounded hover:bg-accent"
            title="Перетащить"
          >⠿</span>
        )}
        <Button
          size="sm" variant="ghost"
          className="h-7 w-7 p-0"
          onClick={() => dispatch({ type: 'toggle-expanded' })}
          title={expanded ? 'Свернуть' : 'Развернуть'}
        >
          {expanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
        </Button>
        {entry && (
          <span className="flex items-center gap-1.5 text-xs text-muted-foreground
            px-2 py-0.5 rounded bg-background border border-border shrink-0">
            <entry.icon className="w-3 h-3" />
            {entry.title}
          </span>
        )}
        <input
          value={title}
          onChange={(e) => dispatch({ type: 'title', value: e.target.value })}
          className="flex-1 min-w-0 author-inline-title text-sm font-medium px-2 py-1"
          placeholder="Название шага"
        />
        <span className="text-xs text-muted-foreground shrink-0 tabular-nums">
          {xp}XP · {minutes}мин
        </span>
        {saving ? (
          <Loader2 className="w-3.5 h-3.5 text-muted-foreground animate-spin" />
        ) : savedAt ? (
          <span className="text-[10px] text-muted-foreground">
            Сохранено {savedAt.toLocaleTimeString('ru', {
              hour: '2-digit', minute: '2-digit',
            })}
          </span>
        ) : null}
        <Button
          size="sm" variant="ghost"
          onClick={() => onPreview(previewStep)}
          title="Предпросмотр"
        >
          <Eye className="w-3.5 h-3.5" />
        </Button>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button size="sm" variant="ghost" className="h-7 w-7 p-0">
              <MoreVertical className="w-3.5 h-3.5" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end">
            <DropdownMenuItem onSelect={() => doSave(false)}>
              <Save className="w-3.5 h-3.5 mr-2" /> Сохранить сейчас
            </DropdownMenuItem>
            <DropdownMenuItem
              onSelect={remove}
              className="text-rose-500 focus:text-rose-600"
            >
              <Trash2 className="w-3.5 h-3.5 mr-2" /> Удалить шаг
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </header>
      {expanded && (
        <div className="p-4 space-y-4">
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted-foreground">XP</span>
              <Input
                type="number" min={0} max={1000}
                value={xp}
                onChange={(e) => dispatch({
                  type: 'xp', value: Number(e.target.value) || 0,
                })}
              />
            </label>
            <label className="block space-y-1">
              <span className="text-xs font-medium text-muted-foreground">
                Минут на шаг
              </span>
              <Input
                type="number" min={1} max={600}
                value={minutes}
                onChange={(e) => dispatch({
                  type: 'minutes', value: Number(e.target.value) || 1,
                })}
              />
            </label>
            <label className="flex items-center gap-2 text-sm pt-5">
              <input
                type="checkbox"
                checked={isGraded}
                onChange={(e) => dispatch({ type: 'graded', value: e.target.checked })}
              />
              Оценивается
            </label>
            <label className="flex items-center gap-2 text-sm pt-5">
              <input
                type="checkbox"
                checked={requiresMentor}
                onChange={(e) => dispatch({ type: 'mentor', value: e.target.checked })}
              />
              Ревью ментора
            </label>
          </div>
          {_renderEditor(step, content, (next) =>
            dispatch({ type: 'content', value: next }),
          )}
          <details className="rounded-md border border-border bg-muted/20 px-3 py-2">
            <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
              Режим эксперта (JSON)
            </summary>
            <div className="mt-3 rounded-md border border-border overflow-hidden">
              <InlineCodeEditor
                value={JSON.stringify(content, null, 2)}
                onChange={(v) => {
                  try {
                    const parsed = JSON.parse(v) as GenericContent
                    dispatch({ type: 'content', value: parsed })
                  } catch { /* ignore until valid */ }
                }}
                language="json"
                height="auto"
                minimal
                showLineNumbers
              />
            </div>
          </details>
          <StepVersionsTab stepId={step.id} baseContent={content} />
        </div>
      )}
    </div>
  )
}
