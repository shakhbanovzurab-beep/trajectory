import { useState } from 'react'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from '@/src/components/ui/dialog'
import {
  FileText, ListChecks, CheckSquare, Type, GitCompareArrows,
  Table2, Code2, Database, NotebookPen, Video, FolderKanban,
  ClipboardCopy, ChevronLeft, GitBranch,
} from 'lucide-react'

export type StepTypeKey =
  | 'block' | 'quiz-single' | 'quiz-multi' | 'quiz-text' | 'quiz-match'
  | 'table' | 'python' | 'sql' | 'notebook' | 'video' | 'project'
  | 'code_snippet' | 'git_task'

interface PaletteEntry {
  key: StepTypeKey
  icon: typeof FileText
  title: string
  description: string
  group: 'content' | 'quiz' | 'code' | 'media'
}

const _ENTRIES: PaletteEntry[] = [
  { key: 'block', icon: FileText, group: 'content',
    title: 'Теория',
    description: 'Текст, формулы, картинки, код — обычный markdown.' },
  { key: 'table', icon: Table2, group: 'content',
    title: 'Таблица данных',
    description: 'Статическая таблица с сортировкой.' },
  { key: 'code_snippet', icon: ClipboardCopy, group: 'content',
    title: 'Код-сниппет',
    description: 'Read-only блок с подсветкой и копированием.' },
  { key: 'quiz-single', icon: ListChecks, group: 'quiz',
    title: 'Тест · один ответ',
    description: 'Вопрос с одним правильным вариантом и объяснением.' },
  { key: 'quiz-multi', icon: CheckSquare, group: 'quiz',
    title: 'Тест · несколько ответов',
    description: 'Чекбоксы с несколькими верными.' },
  { key: 'quiz-text', icon: Type, group: 'quiz',
    title: 'Тест · ввести ответ',
    description: 'Студент вводит слово или число.' },
  { key: 'quiz-match', icon: GitCompareArrows, group: 'quiz',
    title: 'Тест · соединить пары',
    description: 'Соединить элементы двух колонок.' },
  { key: 'python', icon: Code2, group: 'code',
    title: 'Python-задача',
    description: 'Песочница Python с проверкой.' },
  { key: 'sql', icon: Database, group: 'code',
    title: 'SQL-задача',
    description: 'Запрос к учебной БД с автокомплитом.' },
  { key: 'notebook', icon: NotebookPen, group: 'code',
    title: 'Jupyter-notebook',
    description: 'Многоячеечная тетрадь с общим ядром.' },
  { key: 'git_task', icon: GitBranch, group: 'code',
    title: 'Git-задача',
    description: 'Клонировать репозиторий, сделать коммиты, проверка по чеклисту.' },
  { key: 'video', icon: Video, group: 'media',
    title: 'Видеоурок',
    description: 'Встраиваемое видео с обложкой.' },
  { key: 'project', icon: FolderKanban, group: 'media',
    title: 'Проект',
    description: 'Сдача .ipynb/zip ментору.' },
]

const _GROUP_LABEL: Record<PaletteEntry['group'], string> = {
  content: 'Контент',
  quiz: 'Тесты и квизы',
  code: 'Код и практика',
  media: 'Медиа и проект',
}

function paletteEntry(key: StepTypeKey): PaletteEntry | undefined {
  return _ENTRIES.find((e) => e.key === key)
}

export function paletteEntryByStepType(
  stepType: string, mode?: string,
): PaletteEntry | undefined {
  if (stepType === 'quiz') {
    const modeKey = `quiz-${mode ?? 'single'}` as StepTypeKey
    return paletteEntry(modeKey)
  }
  return paletteEntry(stepType as StepTypeKey)
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  onPick: (key: StepTypeKey) => void
}

function _groups(): Array<[PaletteEntry['group'], PaletteEntry[]]> {
  const map = new Map<PaletteEntry['group'], PaletteEntry[]>()
  for (const e of _ENTRIES) {
    if (!map.has(e.group)) map.set(e.group, [])
    map.get(e.group)!.push(e)
  }
  return Array.from(map.entries())
}

export default function StepTypePalette({ open, onOpenChange, onPick }: Props) {
  const [search, setSearch] = useState('')
  const q = search.trim().toLowerCase()
  const filterEntry = (e: PaletteEntry) =>
    !q || e.title.toLowerCase().includes(q) ||
    e.description.toLowerCase().includes(q)

  return (
    <Dialog
      open={open}
      onOpenChange={(v) => { setSearch(''); onOpenChange(v) }}
    >
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Выберите тип шага</DialogTitle>
        </DialogHeader>
        <input
          autoFocus
          placeholder="Поиск по названию…"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full h-9 rounded-md border border-border bg-background px-3
            text-sm outline-none focus:ring-2 focus:ring-primary"
        />
        <div className="space-y-4 max-h-[60vh] overflow-y-auto">
          {_groups().map(([group, entries]) => {
            const visible = entries.filter(filterEntry)
            if (visible.length === 0) return null
            return (
              <section key={group} className="space-y-2">
                <p className="text-xs uppercase tracking-wider font-semibold text-muted-foreground">
                  {_GROUP_LABEL[group]}
                </p>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                  {visible.map((e) => (
                    <button
                      key={e.key}
                      type="button"
                      onClick={() => onPick(e.key)}
                      className="flex items-start gap-3 p-3 text-left rounded-lg
                        border border-border hover:border-primary hover:bg-accent
                        transition-colors"
                    >
                      <div className="w-9 h-9 rounded-md bg-muted flex items-center
                        justify-center shrink-0">
                        <e.icon className="w-4 h-4" />
                      </div>
                      <div className="flex-1 min-w-0">
                        <p className="font-medium text-sm">{e.title}</p>
                        <p className="text-xs text-muted-foreground leading-snug mt-0.5">
                          {e.description}
                        </p>
                      </div>
                      <ChevronLeft className="w-3 h-3 rotate-180 opacity-0
                        group-hover:opacity-100 mt-2" />
                    </button>
                  ))}
                </div>
              </section>
            )
          })}
        </div>
      </DialogContent>
    </Dialog>
  )
}
