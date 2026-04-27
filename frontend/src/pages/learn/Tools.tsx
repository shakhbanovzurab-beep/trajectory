import { useMemo } from 'react'
import { Link } from 'react-router-dom'
import {
  FileText, Video, ListChecks, CheckSquare, Type, GitCompareArrows,
  Table2, Code2, Database, NotebookPen, FolderKanban, ChevronLeft,
  ClipboardCopy,
} from 'lucide-react'
import type { LearnStep } from '@/src/lib/learnApi'
import BlockStep from '@/src/components/learn/BlockStep'
import VideoStep from '@/src/components/learn/VideoStep'
import QuizStep from '@/src/components/learn/QuizStep'
import TableStep from '@/src/components/learn/TableStep'
import PythonStep from '@/src/components/learn/PythonStep'
import SqlStep from '@/src/components/learn/SqlStep'
import NotebookStep from '@/src/components/learn/NotebookStep'
import ProjectStep from '@/src/components/learn/ProjectStep'
import CodeSnippetStep from '@/src/components/learn/CodeSnippetStep'
import { Badge } from '@/src/components/ui/badge'

interface ToolEntry {
  slug: string
  kind: LearnStep['step_type']
  icon: typeof FileText
  title: string
  tagline: string
  capabilities: string[]
  content: Record<string, unknown>
}

function _tools(): ToolEntry[] {
  return [
    {
      slug: 'block', kind: 'block', icon: FileText,
      title: 'Блок теории', tagline: 'Простой markdown-блок с KaTeX-формулами',
      capabilities: [
        'GitHub-flavored markdown (заголовки, таблицы, код)',
        'LaTeX inline $x^2$ и block $$…$$ через rehype-katex',
        'Авто-засчёт прогресса при открытии',
      ],
      content: {
        markdown: (
          '# Блок теории\n\n' +
          'Контентный блок — это просто **markdown**. Используется для вступлений, ' +
          'объяснений и формул типа $\\sigma^2 = E[(X-\\mu)^2]$.\n\n' +
          '- Списки\n- Таблицы\n- `inline code`\n\n' +
          '```python\ndef greet(name):\n    return f"Hello, {name}!"\n```'
        ),
      },
    },
    {
      slug: 'quiz-single', kind: 'quiz', icon: ListChecks,
      title: 'Квиз: один ответ',
      tagline: 'Radio-варианты с per-option объяснениями',
      capabilities: [
        'Объяснение для каждого варианта (правильного и неправильного)',
        'Подсветка верных, ошибочных и пропущенных ответов после проверки',
        'Повторная попытка без потери прогресса',
      ],
      content: {
        mode: 'single',
        prompt: 'Какой p-value теста Дики-Фуллера означает «ряд стационарен»?',
        options: [
          { id: 'a', text: 'p > 0.5', is_correct: false,
            explanation: 'Это означает, что H0 не отвергается.' },
          { id: 'b', text: 'p > 0.05', is_correct: false,
            explanation: 'Порог — наоборот, p < 0.05.' },
          { id: 'c', text: 'p < 0.05', is_correct: true,
            explanation: 'Верно. При p < 0.05 мы отвергаем H0 → ряд стационарен.' },
        ],
      },
    },
    {
      slug: 'quiz-multi', kind: 'quiz', icon: CheckSquare,
      title: 'Квиз: несколько ответов',
      tagline: 'Checkbox-варианты с per-option verdict',
      capabilities: [
        '4 состояния результата: выбран-правильно / выбран-ошибочно / пропущен / игнор',
        'Per-option объяснения для каждого состояния',
      ],
      content: {
        mode: 'multi',
        prompt: 'Какие утверждения про контентный подход верны?',
        options: [
          { id: 'a', text: 'Использует свойства самих предметов', is_correct: true,
            explanation: 'Верно. Контент описывается признаками.' },
          { id: 'b', text: 'Не требует никаких данных', is_correct: false,
            explanation: 'Нет, нужны признаки предметов.' },
          { id: 'c', text: 'Подходит для cold-start по новым предметам',
            is_correct: true,
            explanation: 'Верно. Для нового предмета есть признаки, но нет истории.' },
        ],
      },
    },
    {
      slug: 'quiz-text', kind: 'quiz', icon: Type,
      title: 'Квиз: ввод ответа',
      tagline: 'Открытое поле с нормализацией и объяснением',
      capabilities: [
        'Регистронезависимое сравнение (настраивается)',
        'Несколько допустимых форм ответа',
        'Разные объяснения для правильного и неправильного ответа',
      ],
      content: {
        mode: 'text',
        prompt: 'Какой жанр преобладает в рекомендациях для пользователя `1000010`?',
        placeholder: 'Одно слово, например "fantasy"',
        case_sensitive: false,
        accept: ['Fiction', 'fiction'],
        explanation_correct: '**Верный ответ — Fiction!** За него больше всего голосов.',
        explanation_wrong: 'Подумайте: какой жанр чаще всего встречался в истории пользователя?',
      },
    },
    {
      slug: 'quiz-match', kind: 'quiz', icon: GitCompareArrows,
      title: 'Квиз: соединить пары',
      tagline: 'Drag-to-connect линии между двумя колонками',
      capabilities: [
        'SVG-линии между коннекторами с auto-reflow при ресайзе',
        'Зелёные линии для верных пар, красные для ошибочных',
        'Reset без потери прогресса курса',
      ],
      content: {
        mode: 'match',
        prompt: 'Соедините алгоритм с его характерным гиперпараметром.',
        left: [
          { id: 'rf', text: 'Случайный лес' },
          { id: 'knn', text: 'K-ближайших соседей' },
          { id: 'lr', text: 'Логистическая регрессия' },
        ],
        right: [
          { id: 'k', text: 'Количество соседей' },
          { id: 'n', text: 'Число деревьев' },
          { id: 'reg', text: 'Регуляризация (l1/l2)' },
        ],
        pairs: [
          { left: 'rf', right: 'n' },
          { left: 'knn', right: 'k' },
          { left: 'lr', right: 'reg' },
        ],
      },
    },
    {
      slug: 'table', kind: 'table', icon: Table2,
      title: 'Таблица данных', tagline: 'Статическая таблица с сортировкой по клику',
      capabilities: [
        'Sticky header + hover-подсветка строк',
        'Числовые колонки с tabular-nums и правым выравниванием',
        'NULL отрисовывается курсивом',
        'Сортировка клик по заголовку (ASC/DESC)',
      ],
      content: {
        title: 'Матрица событий пользователей',
        columns: [
          { key: 'user_id', label: 'user_id', type: 'number' },
          { key: 'is_call', label: 'is_call', type: 'number' },
          { key: 'is_message', label: 'is_message', type: 'number' },
          { key: 'is_sale', label: 'is_sale', type: 'number' },
        ],
        rows: [
          { user_id: 1, is_call: 1, is_message: 0, is_sale: 0 },
          { user_id: 2, is_call: 0, is_message: 1, is_sale: 0 },
          { user_id: 3, is_call: 1, is_message: 0, is_sale: 1 },
          { user_id: 4, is_call: 1, is_message: 0, is_sale: 0 },
          { user_id: 5, is_call: 1, is_message: 0, is_sale: 1 },
        ],
      },
    },
    {
      slug: 'code-snippet', kind: 'code_snippet', icon: ClipboardCopy,
      title: 'Код-сниппет',
      tagline: 'Read-only блок с кнопкой «Копировать»',
      capabilities: [
        'Подсветка синтаксиса через Monaco (Python, SQL, TS, …)',
        'Кнопка копирования в буфер обмена в шапке',
        'Имя файла в шапке (опционально)',
        'Auto-height по количеству строк',
      ],
      content: {
        filename: 'preprocess.py',
        language: 'python',
        code: (
          'import pandas as pd\n\n' +
          'def preprocess(df: pd.DataFrame) -> pd.DataFrame:\n' +
          '    df = df.dropna(subset=["target"])\n' +
          '    df["amount"] = df["amount"].astype(float).clip(lower=0)\n' +
          '    df["year"] = pd.to_datetime(df["created_at"]).dt.year\n' +
          '    return df.reset_index(drop=True)\n'
        ),
      },
    },
    {
      slug: 'python', kind: 'python', icon: Code2,
      title: 'Python-ранер',
      tagline: 'Monaco + Pyodide + matplotlib/pandas + подсказка',
      capabilities: [
        'stdout и ошибки под редактором',
        '`plt.show()` → PNG инлайн',
        'Pandas DataFrame последним выражением → HTML-таблица',
        'Кнопка «Подсказка» с markdown от автора',
      ],
      content: {
        starter_code: (
          'import numpy as np\n' +
          'import matplotlib.pyplot as plt\n\n' +
          'x = np.linspace(0, 6.28, 200)\n' +
          'plt.plot(x, np.sin(x))\n' +
          'plt.grid(True); plt.show()\n'
        ),
        packages: ['numpy', 'matplotlib'],
        hint: 'Попробуйте `np.cos(x)` вместо `np.sin(x)`.',
      },
    },
    {
      slug: 'sql', kind: 'sql', icon: Database,
      title: 'SQL-ранер',
      tagline: 'Автокомплит таблиц/колонок из учебной БД',
      capabilities: [
        'Monaco с autocomplete SQL-keywords + tables + columns',
        'Read-only транзакция с 5-секундным statement_timeout',
        'Таблица результатов с NULL-handling',
      ],
      content: {
        starter_query: (
          '-- Начните печатать SELECT — автокомплит покажет таблицы\n' +
          "SELECT table_schema, table_name\n" +
          'FROM information_schema.tables\n' +
          "WHERE table_schema NOT IN ('pg_catalog', 'information_schema')\n" +
          'LIMIT 10;\n'
        ),
        hint: 'Начните печатать `SELECT * FROM ` — покажутся доступные таблицы.',
      },
    },
    {
      slug: 'notebook', kind: 'notebook', icon: NotebookPen,
      title: 'Jupyter-notebook',
      tagline: 'Ячейки code/markdown, shared kernel, шорткаты',
      capabilities: [
        'Shared Python-runtime — переменные живут между ячейками',
        'Shift+Enter / Ctrl+Enter выполняют ячейку',
        'Команды A/B/M/Y/DD в command-mode',
        'Kernel status indicator: idle / busy / starting',
      ],
      content: {
        packages: ['numpy', 'matplotlib'],
        cells: [
          { type: 'markdown', source: '## Shared kernel\nПеременные живут между ячейками.' },
          { type: 'code', source: 'import numpy as np\nx = np.arange(10)\nx' },
          { type: 'code', source: 'print(f"sum = {x.sum()}, mean = {x.mean()}")' },
        ],
      },
    },
    {
      slug: 'video', kind: 'video', icon: Video,
      title: 'Видеоурок',
      tagline: 'Видео из S3 с авто-засчётом при 85% просмотра',
      capabilities: [
        'Источник: S3 / собственный CDN / прямой URL',
        'Progress-tracker по currentTime / duration',
        'Засчитывается при ≥ 85% просмотра',
      ],
      content: { url: '', poster: '' },
    },
    {
      slug: 'project', kind: 'project', icon: FolderKanban,
      title: 'Проект',
      tagline: 'Сдача .ipynb/zip на код-ревью ментору',
      capabilities: [
        'Загрузка артефакта в S3 + текстовый комментарий',
        'SLA-таймер в очереди ментора (по умолчанию 48 ч)',
        'Статусы approved / rejected / needs_review',
      ],
      content: {
        description: 'Сдайте рекомендательную модель .ipynb с выводами.',
        rubric: ['EDA', 'Выбор модели', 'Валидация', 'Интерпретация'],
      },
    },
  ]
}

function _mockStep(tool: ToolEntry): LearnStep {
  return {
    id: 0,
    slug: `demo-${tool.slug}`,
    title: tool.title,
    step_type: tool.kind,
    content: tool.content,
    sort_order: 0,
    xp_reward: 10,
    estimated_minutes: 5,
    is_graded: false,
    requires_mentor: false,
    progress: null,
  }
}

function _render(tool: ToolEntry): React.ReactElement {
  const step = _mockStep(tool)
  const noop = () => undefined
  if (tool.kind === 'block') return <BlockStep step={step} onComplete={noop} />
  if (tool.kind === 'video') {
    return <VideoStep step={step} onComplete={noop} completing={false} />
  }
  if (tool.kind === 'quiz') return <QuizStep step={step} onComplete={noop} />
  if (tool.kind === 'table') return <TableStep step={step} />
  if (tool.kind === 'code_snippet') return <CodeSnippetStep step={step} />
  if (tool.kind === 'python') return <PythonStep step={step} onComplete={noop} />
  if (tool.kind === 'sql') return <SqlStep step={step} onComplete={noop} />
  if (tool.kind === 'notebook') return <NotebookStep step={step} onComplete={noop} />
  if (tool.kind === 'project') return <ProjectStep step={step} onComplete={noop} />
  return <p className="text-muted-foreground">—</p>
}

export default function LearnTools() {
  const tools = useMemo(() => _tools(), [])
  return (
    <div className="min-h-screen bg-background">
      <div className="max-w-5xl mx-auto px-6 py-10 space-y-10">
        <header className="space-y-3">
          <Link
            to="/learn"
            className="inline-flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground"
          >
            <ChevronLeft className="w-3 h-3" /> К каталогу
          </Link>
          <h1 className="text-4xl font-bold tracking-tight">Инструменты обучения</h1>
          <p className="text-lg text-muted-foreground max-w-2xl">
            11 шаблонов шагов: блоки теории, квизы четырёх видов, таблицы,
            Python- и SQL-ранеры, Jupyter-notebook, видео и проектная сдача.
          </p>
          <div className="flex flex-wrap gap-2 pt-2">
            {tools.map((t) => (
              <a key={t.slug} href={`#${t.slug}`}>
                <Badge variant="outline" className="hover:bg-accent cursor-pointer">
                  <t.icon className="w-3 h-3 mr-1" />
                  {t.title.split(': ')[0].split(' — ')[0]}
                </Badge>
              </a>
            ))}
          </div>
        </header>

        <div className="space-y-16">
          {tools.map((tool, idx) => (
            <section
              key={tool.slug}
              id={tool.slug}
              className="scroll-mt-8 space-y-5 border-t border-border pt-10 first:border-t-0 first:pt-0"
            >
              <div className="flex items-start gap-4">
                <div className="w-11 h-11 rounded-lg bg-muted flex items-center justify-center shrink-0">
                  <tool.icon className="w-5 h-5 text-foreground" />
                </div>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-xs text-muted-foreground tabular-nums">
                      {String(idx + 1).padStart(2, '0')}
                    </span>
                    <h2 className="text-2xl font-bold">{tool.title}</h2>
                    <Badge variant="secondary" className="font-mono text-[10px]">
                      {tool.kind}
                    </Badge>
                  </div>
                  <p className="text-muted-foreground mt-1">{tool.tagline}</p>
                </div>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-[1fr_2fr] gap-6">
                <div>
                  <p className="text-xs uppercase tracking-wider font-semibold text-muted-foreground mb-2">
                    Возможности
                  </p>
                  <ul className="space-y-1.5 text-sm">
                    {tool.capabilities.map((c) => (
                      <li key={c} className="flex items-start gap-2">
                        <span className="text-sky-500 mt-1">▸</span>
                        <span className="text-foreground/90">{c}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="rounded-xl border border-border bg-card/50 p-5">
                  <p className="text-xs uppercase tracking-wider font-semibold text-muted-foreground mb-4">
                    Превью
                  </p>
                  {_render(tool)}
                </div>
              </div>
            </section>
          ))}
        </div>
      </div>
    </div>
  )
}
