// Content type definitions and starter templates for each step type.

export interface BlockContent {
  markdown: string
}

export interface VideoContent {
  url: string
  poster: string
}

export interface CodeSnippetContent {
  code: string
  language: string
  filename: string
}

export interface PythonContent {
  starter_code: string
  packages: string[]
  hint: string
  tests: string
  expected_output: string
}

export interface SqlExpected {
  columns: string[]
  rows: unknown[][]
  ordered: boolean
}

export interface SqlContent {
  starter_query: string
  hint: string
  expected?: SqlExpected
}

export interface TableColumn {
  key: string
  label: string
  type: 'text' | 'number' | 'date'
}

export interface TableContent {
  columns: TableColumn[]
  rows: unknown[][]
}

export interface ProjectContent {
  prompt: string
  rubric: string[]
}

export interface NotebookCell {
  type: 'code' | 'markdown'
  source: string
}

export interface NotebookContent {
  cells: NotebookCell[]
}

export interface QuizOption {
  id: string
  text: string
  is_correct: boolean
  explanation: string
}

export interface QuizSingleContent {
  mode: 'single'
  prompt: string
  options: QuizOption[]
}

export interface QuizMultiContent {
  mode: 'multi'
  prompt: string
  options: QuizOption[]
}

export interface QuizTextContent {
  mode: 'text'
  prompt: string
  placeholder: string
  accept: string[]
  case_sensitive: boolean
  explanation_correct: string
  explanation_wrong: string
}

export interface QuizMatchItem {
  id: string
  text: string
}

export interface QuizMatchPair {
  left: string
  right: string
}

export interface QuizMatchContent {
  mode: 'match'
  left: QuizMatchItem[]
  right: QuizMatchItem[]
  pairs: QuizMatchPair[]
}

export type QuizContent =
  | QuizSingleContent
  | QuizMultiContent
  | QuizTextContent
  | QuizMatchContent

function _opt(prefix: string): QuizOption {
  return { id: `${prefix}-${Math.random().toString(36).slice(2, 7)}`, text: '', is_correct: false, explanation: '' }
}

function _item(prefix: string): QuizMatchItem {
  return { id: `${prefix}-${Math.random().toString(36).slice(2, 7)}`, text: '' }
}

export function blockTemplate(): BlockContent {
  return { markdown: '# Заголовок\n\nТекст урока…' }
}

export interface GitTaskContent {
  instructions: string
  default_branch: string
  starter_files: Record<string, string>
  checks: Array<Record<string, unknown>>
}

export function gitTaskTemplate(): GitTaskContent {
  return {
    instructions: 'Склонируйте репозиторий, создайте ветку feat/intro, добавьте коммит…',
    default_branch: 'main',
    starter_files: { 'README.md': '# Стартовый репозиторий\n' },
    checks: [{ type: 'branch_exists', branch: 'feat/intro' }],
  }
}

export function videoTemplate(): VideoContent {
  return { url: '', poster: '' }
}

export function codeSnippetTemplate(): CodeSnippetContent {
  return { code: '', language: 'python', filename: '' }
}

export function pythonTemplate(): PythonContent {
  return { starter_code: '# Ваш код здесь\n', packages: [], hint: '', tests: '', expected_output: '' }
}

export function sqlTemplate(): SqlContent {
  return { starter_query: 'SELECT * FROM ', hint: '' }
}

export function tableTemplate(): TableContent {
  return {
    columns: [{ key: 'col1', label: 'Колонка 1', type: 'text' }],
    rows: [['']],
  }
}

export function projectTemplate(): ProjectContent {
  return { prompt: '', rubric: [''] }
}

export function notebookTemplate(): NotebookContent {
  return { cells: [{ type: 'markdown', source: '## Введение' }, { type: 'code', source: '' }] }
}

export function quizSingleTemplate(): QuizSingleContent {
  return { mode: 'single', prompt: '', options: [_opt('a'), _opt('b'), _opt('c')] }
}

export function quizMultiTemplate(): QuizMultiContent {
  return { mode: 'multi', prompt: '', options: [_opt('a'), _opt('b'), _opt('c')] }
}

export function quizTextTemplate(): QuizTextContent {
  return {
    mode: 'text', prompt: '', placeholder: '', accept: [],
    case_sensitive: false, explanation_correct: '', explanation_wrong: '',
  }
}

export function quizMatchTemplate(): QuizMatchContent {
  return {
    mode: 'match',
    left: [_item('l'), _item('l'), _item('l')],
    right: [_item('r'), _item('r'), _item('r')],
    pairs: [],
  }
}
