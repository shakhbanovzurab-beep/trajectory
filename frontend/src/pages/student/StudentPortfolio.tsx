import {
  useEffect, useRef, useCallback, useReducer, useState, lazy, Suspense,
} from 'react'
import Papa from 'papaparse'
import { useAppStore } from '@/src/lib/store'
import { cn } from '@/src/lib/utils'
import { toast } from 'sonner'
import {
  HardDrive, FolderOpen, Folder, FileText, File, Image as ImageIcon,
  Upload, LayoutGrid, List, MoreVertical, Trash2, Pencil,
  Share2, Download, ChevronRight, Plus, X, Loader2,
  Video, Eye, CheckSquare, Search, Copy, ExternalLink, FolderInput,
} from 'lucide-react'
import { Button } from '@/src/components/ui/button'
import { Progress } from '@/src/components/ui/progress'

const MonacoEditor = lazy(() => import('@monaco-editor/react'))

/* ── Types ─────────────────────────────────────────────────── */

interface FileItem {
  id: string
  name: string
  is_folder: boolean
  parent_id: string | null
  size: number
  mime_type: string | null
  created_at: string
  short_url: string | null
}

interface StorageStats { used_bytes: number; limit_bytes: number; file_count: number }
interface Crumb { id: string | null; name: string; key: string }
interface ContextMenuState { x: number; y: number; file: FileItem }
interface UploadTask { id: string; name: string; progress: number; done: boolean; error: string | null }

/* ── State / Reducer ────────────────────────────────────────── */

interface State {
  files: FileItem[]
  stats: StorageStats | null
  crumbs: Crumb[]
  viewMode: 'grid' | 'list'
  loading: boolean
  dragOver: boolean
  contextMenu: ContextMenuState | null
  renameId: string | null
  renameName: string
  newFolderOpen: boolean
  newFolderName: string
  uploadTasks: UploadTask[]
  selected: string[]
  previewFile: FileItem | null
  shareUrl: string | null
  searchQuery: string
  movingFile: FileItem | null
  hasCompany: boolean | null
}

type Action =
  | { type: 'SET_FILES'; files: FileItem[] }
  | { type: 'SET_STATS'; stats: StorageStats }
  | { type: 'SET_LOADING'; loading: boolean }
  | { type: 'SET_DRAG'; dragOver: boolean }
  | { type: 'SET_VIEW'; viewMode: 'grid' | 'list' }
  | { type: 'OPEN_FOLDER'; crumb: Omit<Crumb, 'key'> }
  | { type: 'NAV_CRUMB'; idx: number }
  | { type: 'SET_CONTEXT'; menu: ContextMenuState | null }
  | { type: 'SET_RENAME_ID'; id: string | null }
  | { type: 'SET_RENAME_NAME'; name: string }
  | { type: 'SET_FOLDER_DIALOG'; open: boolean }
  | { type: 'SET_FOLDER_NAME'; name: string }
  | { type: 'SET_UPLOAD_TASKS'; tasks: UploadTask[] }
  | { type: 'UPDATE_UPLOAD_TASK'; id: string; progress: number; done?: boolean; error?: string | null }
  | { type: 'CLEAR_UPLOAD_TASKS' }
  | { type: 'TOGGLE_SELECT'; id: string }
  | { type: 'SELECT_ALL'; ids: string[] }
  | { type: 'CLEAR_SELECT' }
  | { type: 'SET_PREVIEW'; file: FileItem | null }
  | { type: 'SET_SHARE_URL'; url: string | null }
  | { type: 'SET_SEARCH'; query: string }
  | { type: 'SET_MOVING'; file: FileItem | null }
  | { type: 'SET_HAS_COMPANY'; has: boolean }

const INITIAL: State = {
  files: [], stats: null,
  crumbs: [{ id: null, name: 'Файлы', key: 'root' }],
  viewMode: 'grid', loading: false, dragOver: false,
  contextMenu: null, renameId: null, renameName: '',
  newFolderOpen: false, newFolderName: '',
  uploadTasks: [], selected: [],
  previewFile: null, shareUrl: null,
  searchQuery: '', movingFile: null,
  hasCompany: null,
}

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'SET_FILES': return { ...state, files: action.files, loading: false, selected: [] }
    case 'SET_STATS': return { ...state, stats: action.stats }
    case 'SET_LOADING': return { ...state, loading: action.loading }
    case 'SET_DRAG': return { ...state, dragOver: action.dragOver }
    case 'SET_VIEW': return { ...state, viewMode: action.viewMode }
    case 'OPEN_FOLDER': return {
      ...state,
      crumbs: [...state.crumbs, { ...action.crumb, key: action.crumb.id ?? 'root' }],
      selected: [], searchQuery: '',
    }
    case 'NAV_CRUMB': return { ...state, crumbs: state.crumbs.slice(0, action.idx + 1), selected: [], searchQuery: '' }
    case 'SET_CONTEXT': return { ...state, contextMenu: action.menu }
    case 'SET_RENAME_ID': {
      if (!action.id) return { ...state, renameId: null, renameName: '', contextMenu: null }
      const file = state.files.find(f => f.id === action.id)
      return { ...state, renameId: action.id, renameName: file?.name ?? '', contextMenu: null }
    }
    case 'SET_RENAME_NAME': return { ...state, renameName: action.name }
    case 'SET_FOLDER_DIALOG': return {
      ...state, newFolderOpen: action.open, newFolderName: action.open ? '' : state.newFolderName,
    }
    case 'SET_FOLDER_NAME': return { ...state, newFolderName: action.name }
    case 'SET_UPLOAD_TASKS': return { ...state, uploadTasks: action.tasks }
    case 'UPDATE_UPLOAD_TASK': return {
      ...state,
      uploadTasks: state.uploadTasks.map(t =>
        t.id !== action.id ? t : {
          ...t, progress: action.progress,
          done: action.done ?? t.done,
          error: action.error !== undefined ? action.error : t.error,
        },
      ),
    }
    case 'CLEAR_UPLOAD_TASKS': return { ...state, uploadTasks: [] }
    case 'TOGGLE_SELECT': return {
      ...state,
      selected: state.selected.includes(action.id)
        ? state.selected.filter(id => id !== action.id)
        : [...state.selected, action.id],
    }
    case 'SELECT_ALL': return { ...state, selected: action.ids }
    case 'CLEAR_SELECT': return { ...state, selected: [] }
    case 'SET_PREVIEW': return { ...state, previewFile: action.file, contextMenu: null }
    case 'SET_SHARE_URL': return { ...state, shareUrl: action.url }
    case 'SET_SEARCH': return { ...state, searchQuery: action.query }
    case 'SET_MOVING': return { ...state, movingFile: action.file, contextMenu: null }
    case 'SET_HAS_COMPANY': return { ...state, hasCompany: action.has }
    default: return state
  }
}

/* ── i18n ───────────────────────────────────────────────────── */

interface Translations {
  pageTitle: string
  filesLabel: string
  storageInfo: (used: string, limit: string, count: number) => string
  searchPlaceholder: string
  folder: string
  upload: string
  grid: string
  list: string
  newFolder: string
  folderNamePlaceholder: string
  cancel: string
  create: string
  close: string
  nothingFound: string
  dropHint: string
  name: string
  size: string
  date: string
  preview: string
  download: string
  share: string
  move: string
  rename: string
  delete: string
  moveDialogTitle: (name: string) => string
  moveHere: string
  noFolders: string
  shareDialogTitle: string
  copyLink: string
  open: string
  uploadDone: string
  uploadProgress: (n: number) => string
  selected: (n: number) => string
  selectAll: (n: number) => string
  deselect: string
  foundCount: (found: number, total: number) => string
  noCompanyNotice: string
  noCompanyLink: string
  dropZoneLabel: string
  menuLabel: string
  errorLoading: string
  errorNetwork: string
  errorLoadFile: string
  uploadedCount: (n: number) => string
  linkCopied: string
  errorMove: string
  moved: string
  errorRename: string
  deleted: string
  errorDelete: string
  errorBulkDelete: string
  errorDownload: string
  errorShare: string
  errorCreateFolder: string
  errorUploadFiles: string
  filesTooBig: string
  noData: string
  csvRowsInfo: (shown: number, total: number) => string
  previewUnavailable: string
  downloadFile: string
}

function buildTranslations(ru: boolean): Translations {
  if (ru) {
    return {
      pageTitle: 'Файлы',
      filesLabel: 'Файлы',
      storageInfo: (used, limit, count) => `${used} из ${limit} · ${count} файлов`,
      searchPlaceholder: 'Поиск...',
      folder: 'Папка',
      upload: 'Загрузить',
      grid: 'Сетка',
      list: 'Список',
      newFolder: 'Новая папка',
      folderNamePlaceholder: 'Название папки',
      cancel: 'Отмена',
      create: 'Создать',
      close: 'Закрыть',
      nothingFound: 'Ничего не найдено',
      dropHint: 'Перетащите файлы сюда или нажмите «Загрузить»',
      name: 'Название',
      size: 'Размер',
      date: 'Дата',
      preview: 'Просмотр',
      download: 'Скачать',
      share: 'Поделиться',
      move: 'Переместить',
      rename: 'Переименовать',
      delete: 'Удалить',
      moveDialogTitle: (name) => `Переместить «${name}»`,
      moveHere: 'Переместить сюда',
      noFolders: 'Нет папок',
      shareDialogTitle: 'Ссылка для общего доступа',
      copyLink: 'Скопировать ссылку',
      open: 'Открыть',
      uploadDone: 'Загрузка завершена',
      uploadProgress: (n) => `Загрузка ${n}...`,
      selected: (n) => `${n} выбрано`,
      selectAll: (n) => `Выбрать все ${n}`,
      deselect: 'Снять выбор',
      foundCount: (found, total) => `Найдено: ${found} из ${total}`,
      noCompanyNotice: 'чтобы получить доступ к файловому хранилищу.',
      noCompanyLink: 'Заполните профиль компании',
      dropZoneLabel: 'Область загрузки файлов',
      menuLabel: 'Меню',
      errorLoading: 'Ошибка загрузки',
      errorNetwork: 'Ошибка сети',
      errorLoadFile: 'Не удалось загрузить файл',
      uploadedCount: (n) => `Загружено: ${n} файлов`,
      linkCopied: 'Ссылка скопирована',
      errorMove: 'Не удалось переместить',
      moved: 'Перемещено',
      errorRename: 'Не удалось переименовать',
      deleted: 'Удалено',
      errorDelete: 'Не удалось удалить',
      errorBulkDelete: 'Ошибка при удалении',
      errorDownload: 'Не удалось скачать файл',
      errorShare: 'Не удалось создать ссылку',
      errorCreateFolder: 'Не удалось создать папку',
      errorUploadFiles: 'Не удалось загрузить файлы',
      filesTooBig: '/* Файл слишком большой для предпросмотра */',
      noData: 'Нет данных',
      csvRowsInfo: (shown, total) => `Показаны первые ${shown} строк из ${total}`,
      previewUnavailable: 'Предпросмотр недоступен для этого типа файла',
      downloadFile: 'Скачать файл',
    }
  }
  return {
    pageTitle: 'Files',
    filesLabel: 'Files',
    storageInfo: (used, limit, count) => `${used} of ${limit} · ${count} files`,
    searchPlaceholder: 'Search...',
    folder: 'Folder',
    upload: 'Upload',
    grid: 'Grid',
    list: 'List',
    newFolder: 'New Folder',
    folderNamePlaceholder: 'Folder name',
    cancel: 'Cancel',
    create: 'Create',
    close: 'Close',
    nothingFound: 'Nothing found',
    dropHint: 'Drop files here or click "Upload"',
    name: 'Name',
    size: 'Size',
    date: 'Date',
    preview: 'Preview',
    download: 'Download',
    share: 'Share',
    move: 'Move',
    rename: 'Rename',
    delete: 'Delete',
    moveDialogTitle: (name) => `Move "${name}"`,
    moveHere: 'Move here',
    noFolders: 'No folders',
    shareDialogTitle: 'Shared link',
    copyLink: 'Copy link',
    open: 'Open',
    uploadDone: 'Upload complete',
    uploadProgress: (n) => `Uploading ${n}...`,
    selected: (n) => `${n} selected`,
    selectAll: (n) => `Select all ${n}`,
    deselect: 'Deselect',
    foundCount: (found, total) => `Found: ${found} of ${total}`,
    noCompanyNotice: 'to access file storage.',
    noCompanyLink: 'Complete your company profile',
    dropZoneLabel: 'File upload area',
    menuLabel: 'Menu',
    errorLoading: 'Loading error',
    errorNetwork: 'Network error',
    errorLoadFile: 'Failed to load file',
    uploadedCount: (n) => `Uploaded: ${n} files`,
    linkCopied: 'Link copied',
    errorMove: 'Failed to move',
    moved: 'Moved',
    errorRename: 'Failed to rename',
    deleted: 'Deleted',
    errorDelete: 'Failed to delete',
    errorBulkDelete: 'Error while deleting',
    errorDownload: 'Failed to download file',
    errorShare: 'Failed to create link',
    errorCreateFolder: 'Failed to create folder',
    errorUploadFiles: 'Failed to upload files',
    filesTooBig: '/* File too large for preview */',
    noData: 'No data',
    csvRowsInfo: (shown, total) => `Showing first ${shown} rows of ${total}`,
    previewUnavailable: 'Preview not available for this file type',
    downloadFile: 'Download file',
  }
}

/* ── Helpers ────────────────────────────────────────────────── */

const SIZE_UNITS_RU = ['Б', 'КБ', 'МБ', 'ГБ']
const SIZE_UNITS_EN = ['B', 'KB', 'MB', 'GB']

function formatBytes(bytes: number, ru: boolean): string {
  if (bytes === 0) return ru ? '0 Б' : '0 B'
  const k = 1024
  const units = ru ? SIZE_UNITS_RU : SIZE_UNITS_EN
  const i = Math.floor(Math.log(bytes) / Math.log(k))
  return `${(bytes / k ** i).toFixed(i > 1 ? 1 : 0)} ${units[i]}`
}

function formatDate(iso: string): string {
  try {
    return new Date(iso).toLocaleDateString('ru-RU', { day: '2-digit', month: 'short', year: 'numeric' })
  } catch { return iso }
}

type PreviewType = 'image' | 'video' | 'pdf' | 'code' | 'csv' | 'unsupported'

const CODE_EXTS = new Set([
  'py', 'js', 'jsx', 'ts', 'tsx', 'go', 'rs', 'json', 'yaml', 'yml', 'toml',
  'md', 'html', 'css', 'sh', 'bash', 'sql', 'xml', 'rb', 'php', 'java',
  'c', 'cpp', 'cs', 'txt', 'log', 'env', 'swift', 'kt', 'r', 'lua',
])

const LANG_MAP: Record<string, string> = {
  py: 'python', js: 'javascript', jsx: 'javascript', ts: 'typescript', tsx: 'typescript',
  go: 'go', rs: 'rust', json: 'json', yaml: 'yaml', yml: 'yaml', toml: 'toml',
  md: 'markdown', html: 'html', css: 'css', sh: 'shell', bash: 'shell', sql: 'sql',
  xml: 'xml', rb: 'ruby', php: 'php', java: 'java', c: 'c', cpp: 'cpp', cs: 'csharp',
  swift: 'swift', kt: 'kotlin', r: 'r', lua: 'lua',
}

function getExt(name: string): string {
  return name.split('.').pop()?.toLowerCase() ?? ''
}

function getPreviewType(name: string, mime: string | null): PreviewType {
  const m = mime ?? ''
  if (m.startsWith('image/')) return 'image'
  if (m.startsWith('video/')) return 'video'
  if (m === 'application/pdf') return 'pdf'
  const ext = getExt(name)
  if (m === 'text/csv' || ext === 'csv') return 'csv'
  if (CODE_EXTS.has(ext) || m.startsWith('text/')) return 'code'
  return 'unsupported'
}

function detectLanguage(name: string, mime: string | null): string {
  return LANG_MAP[getExt(name)] ?? (mime?.startsWith('text/') ? 'plaintext' : 'plaintext')
}

function FileIcon({ mime, isFolder, className }: { mime: string | null; isFolder: boolean; className?: string }) {
  if (isFolder) return <Folder className={cn('text-yellow-400', className)} />
  if (mime?.startsWith('image/')) return <ImageIcon className={cn('text-blue-400', className)} />
  if (mime?.startsWith('video/')) return <Video className={cn('text-purple-400', className)} />
  if (mime === 'application/pdf') return <FileText className={cn('text-red-400', className)} />
  if (mime?.includes('text') || CODE_EXTS.has(getExt(''))) return <FileText className={cn('text-green-400', className)} />
  return <File className={cn('text-muted-foreground', className)} />
}

/* ── Async helpers (outside component) ─────────────────────── */

function triggerDownload(url: string, filename: string) {
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  a.target = '_blank'
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
}

async function fetchDownloadUrl(fileId: string, token: string | null): Promise<string> {
  const headers = token ? { Authorization: `Bearer ${token}` } : {}
  const res = await fetch(`/api/student/portfolio/download-url/${fileId}`, { headers })
  if (!res.ok) throw new Error('Failed to get URL')
  const { url } = await res.json()
  return url as string
}

async function loadPreviewContent(
  fileId: string, type: PreviewType, fileSize: number, token: string | null, filesTooBigMsg: string,
): Promise<{ content?: string; csvRows?: string[][] }> {
  if (type !== 'code' && type !== 'csv') return {}
  if (fileSize > 5 * 1024 * 1024) return { content: filesTooBigMsg }
  const headers = token ? { Authorization: `Bearer ${token}` } : {}
  const res = await fetch(`/api/student/portfolio/content/${fileId}`, { headers })
  if (!res.ok) throw new Error('Failed to load content')
  const text = await res.text()
  if (type === 'csv') {
    const result = Papa.parse<string[]>(text, { skipEmptyLines: true })
    return { csvRows: result.data }
  }
  return { content: text }
}

function uploadOneFile(
  file: File,
  taskId: string,
  parentId: string | null,
  token: string | null,
  errorLoading: string,
  errorNetwork: string,
  onProgress: (id: string, progress: number, done: boolean, error: string | null) => void,
): Promise<boolean> {
  return new Promise(resolve => {
    const xhr = new XMLHttpRequest()
    const form = new FormData()
    form.append('file', file)
    const qs = parentId ? `?parent_id=${parentId}` : ''
    xhr.open('POST', `/api/student/portfolio/upload${qs}`)
    if (token) xhr.setRequestHeader('Authorization', `Bearer ${token}`)
    xhr.upload.onprogress = e => {
      if (e.lengthComputable) onProgress(taskId, Math.round((e.loaded / e.total) * 100), false, null)
    }
    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        onProgress(taskId, 100, true, null)
        resolve(true)
      } else {
        let detail = errorLoading
        try { detail = JSON.parse(xhr.responseText).detail ?? detail } catch { /* noop */ }
        onProgress(taskId, 0, true, detail)
        resolve(false)
      }
    }
    xhr.onerror = () => { onProgress(taskId, 0, true, errorNetwork); resolve(false) }
    xhr.send(form)
  })
}

/* ── FilePreviewModal ───────────────────────────────────────── */

interface PreviewState {
  url: string | null; content: string | null; csvRows: string[][] | null
  loading: boolean; error: string | null
}
type PreviewAction =
  | { type: 'LOADING' }
  | { type: 'LOADED'; url: string; content?: string; csvRows?: string[][] }
  | { type: 'ERROR'; error: string }

function previewReducer(st: PreviewState, a: PreviewAction): PreviewState {
  switch (a.type) {
    case 'LOADING': return { url: null, content: null, csvRows: null, loading: true, error: null }
    case 'LOADED': return { url: a.url, content: a.content ?? null, csvRows: a.csvRows ?? null, loading: false, error: null }
    case 'ERROR': return { ...st, loading: false, error: a.error }
    default: return st
  }
}

interface PreviewProps {
  file: FileItem
  token: string | null
  t: Translations
  ru: boolean
  onClose: () => void
  onDownload: () => void
}

function FilePreviewModal({ file, token, t, ru, onClose, onDownload }: PreviewProps) {
  const [ps, previewDispatch] = useReducer(previewReducer, { url: null, content: null, csvRows: null, loading: true, error: null })
  const type = getPreviewType(file.name, file.mime_type)

  useEffect(() => {
    let cancelled = false
    previewDispatch({ type: 'LOADING' })
    fetchDownloadUrl(file.id, token)
      .then(async presigned => {
        if (cancelled) return
        const extra = await loadPreviewContent(file.id, type, file.size, token, t.filesTooBig)
        if (!cancelled) previewDispatch({ type: 'LOADED', url: presigned, ...extra })
      })
      .catch(() => { if (!cancelled) previewDispatch({ type: 'ERROR', error: t.errorLoadFile }) })
    return () => { cancelled = true }
  }, [file.id, file.size, type, token, t.filesTooBig, t.errorLoadFile])

  return (
    <div className="fixed inset-0 z-[200] flex flex-col bg-black/80 backdrop-blur-sm" role="dialog" aria-modal="true" aria-label={file.name}>
      <div className="flex items-center justify-between px-4 py-2 bg-zinc-900 border-b border-white/10 shrink-0">
        <div className="flex items-center gap-2 min-w-0">
          <FileIcon mime={file.mime_type} isFolder={false} className="size-4 shrink-0" />
          <span className="text-sm font-medium truncate">{file.name}</span>
          <span className="text-xs text-muted-foreground shrink-0">{formatBytes(file.size, ru)}</span>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <Button variant="outline" size="sm" onClick={onDownload}><Download className="size-3.5 mr-1" />{t.download}</Button>
          <button type="button" onClick={onClose} className="p-1.5 rounded hover:bg-white/10 transition-colors"><X className="size-4" /></button>
        </div>
      </div>
      <div className="flex-1 overflow-auto flex flex-col min-h-0 p-4">
        <PreviewBody url={ps.url} content={ps.content} csvRows={ps.csvRows} loading={ps.loading} error={ps.error} type={type} file={file} t={t} ru={ru} onDownload={onDownload} />
      </div>
    </div>
  )
}

interface PreviewBodyProps {
  url: string | null; content: string | null; csvRows: string[][] | null
  loading: boolean; error: string | null; type: PreviewType
  file: FileItem; t: Translations; ru: boolean; onDownload: () => void
}

function PreviewBody({ url, content, csvRows, loading, error, type, file, t, ru, onDownload }: PreviewBodyProps) {
  if (loading) return <div className="flex-1 flex items-center justify-center"><Loader2 className="size-8 animate-spin text-muted-foreground" /></div>
  if (error) return (
    <div className="flex-1 flex flex-col items-center justify-center gap-3 text-muted-foreground">
      <p>{error}</p>
      <Button variant="outline" size="sm" onClick={onDownload}><Download className="size-3.5 mr-1" />{t.download}</Button>
    </div>
  )
  if (!url) return null
  if (type === 'image') return <img src={url} alt={file.name} className="max-w-full max-h-full object-contain mx-auto rounded-lg shadow-xl" />
  if (type === 'video') return <video aria-label="Видео" src={url} controls className="max-w-full max-h-full mx-auto rounded-lg shadow-xl" ><track kind="captions" /></video>
  if (type === 'pdf') return <iframe src={url} title={file.name} className="w-full flex-1 rounded-lg border border-white/10 min-h-[70vh]" sandbox="" />
  if (type === 'csv') return <CsvTable rows={csvRows ?? []} t={t} />
  if (type === 'code' && content !== null) return <CodeViewer content={content} file={file} />
  return (
    <div className="flex-1 flex flex-col items-center justify-center gap-4 text-muted-foreground">
      <File className="size-16 opacity-30" />
      <p className="text-sm">{t.previewUnavailable}</p>
      <Button variant="outline" onClick={onDownload}><Download className="size-4 mr-2" />{t.downloadFile}</Button>
    </div>
  )
}

function CodeViewer({ content, file }: { content: string; file: FileItem }) {
  const lang = detectLanguage(file.name, file.mime_type)
  return (
    <div className="flex-1 rounded-lg overflow-hidden border border-white/10 min-h-[60vh]">
      <Suspense fallback={<div className="flex items-center justify-center h-full"><Loader2 className="animate-spin" /></div>}>
        <MonacoEditor
          language={lang}
          value={content}
          theme="vs-dark"
          options={{ readOnly: true, minimap: { enabled: false }, fontSize: 13, scrollBeyondLastLine: false }}
          height="100%"
        />
      </Suspense>
    </div>
  )
}

function CsvTable({ rows, t }: { rows: string[][]; t: Translations }) {
  if (rows.length === 0) return <p className="text-muted-foreground text-sm text-center py-8">{t.noData}</p>
  const headers = rows[0]
  const body = rows.slice(1, 201)
  return (
    <div className="overflow-auto rounded-lg border border-white/10">
      <table className="min-w-full text-xs">
        <thead className="bg-zinc-800 sticky top-0">
          <tr>
            {headers.map((h, hIdx) => (
              <th key={`h-${hIdx}`} className="px-3 py-2 text-left font-medium text-muted-foreground border-b border-white/10 whitespace-nowrap">{h}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {body.map((row, rowIdx) => (
            <tr key={`r-${rowIdx}`} className={rowIdx % 2 === 0 ? 'bg-zinc-900' : 'bg-zinc-800/50'}>
              {row.map((cell, colIdx) => (
                <td key={`c-${colIdx}`} className="px-3 py-1.5 border-b border-white/5 whitespace-nowrap max-w-[200px] truncate">{cell}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      {rows.length > 201 && <p className="text-xs text-muted-foreground px-3 py-2">{t.csvRowsInfo(200, rows.length - 1)}</p>}
    </div>
  )
}

/* ── MoveFolderDialog ───────────────────────────────────────── */

interface MoveState {
  folders: FileItem[]
  loading: boolean
  crumbs: Crumb[]
}

type MoveAction =
  | { type: 'LOADED'; folders: FileItem[] }
  | { type: 'LOADING' }
  | { type: 'OPEN_FOLDER'; crumb: Omit<Crumb, 'key'> }
  | { type: 'NAV_CRUMB'; idx: number }

function moveReducer(state: MoveState, action: MoveAction): MoveState {
  switch (action.type) {
    case 'LOADING': return { ...state, loading: true }
    case 'LOADED': return { ...state, folders: action.folders, loading: false }
    case 'OPEN_FOLDER': return {
      ...state,
      crumbs: [...state.crumbs, { ...action.crumb, key: action.crumb.id ?? 'root' }],
    }
    case 'NAV_CRUMB': return { ...state, crumbs: state.crumbs.slice(0, action.idx + 1) }
    default: return state
  }
}

interface MoveFolderDialogProps {
  file: FileItem
  token: string | null
  t: Translations
  onClose: () => void
  onMoved: () => void
}

function MoveFolderDialog({ file, token, t, onClose, onMoved }: MoveFolderDialogProps) {
  const [ms, mDispatch] = useReducer(moveReducer, {
    folders: [],
    loading: false,
    crumbs: [{ id: null, name: t.filesLabel, key: 'root' }],
  })

  const currentId = ms.crumbs[ms.crumbs.length - 1].id
  const headers = token ? { Authorization: `Bearer ${token}` } : {}

  const loadFolders = useCallback(async (parentId: string | null) => {
    mDispatch({ type: 'LOADING' })
    const qs = parentId ? `?parent_id=${parentId}` : ''
    const res = await fetch(`/api/student/portfolio/list${qs}`, { headers })
    if (!res.ok) { mDispatch({ type: 'LOADED', folders: [] }); return }
    const all: FileItem[] = await res.json()
    mDispatch({ type: 'LOADED', folders: all.filter(f => f.is_folder && f.id !== file.id) })
  }, [file.id, token])

  useEffect(() => { loadFolders(currentId) }, [currentId, loadFolders])

  const handleMove = useCallback(async () => {
    const res = await fetch(`/api/student/portfolio/${file.id}/move`, {
      method: 'PATCH',
      headers: { ...headers, 'Content-Type': 'application/json' },
      body: JSON.stringify({ parent_id: currentId }),
    })
    if (!res.ok) { toast.error(t.errorMove); return }
    toast.success(t.moved)
    onMoved()
    onClose()
  }, [file.id, currentId, token, onMoved, onClose, t.errorMove, t.moved])

  return (
    <div className="fixed inset-0 z-[400] flex items-center justify-center bg-black/60" role="dialog" aria-modal="true" aria-label={t.move}>
      <div className="bg-card rounded-xl border p-5 w-[420px] space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">{t.moveDialogTitle(file.name)}</h3>
          <button type="button" onClick={onClose} aria-label={t.close}><X className="size-4" /></button>
        </div>
        <nav className="flex items-center gap-1 text-sm flex-wrap">
          {ms.crumbs.map((crumb, idx) => (
            <div key={crumb.key} className="flex items-center gap-1">
              {idx > 0 && <ChevronRight className="size-3 text-muted-foreground" />}
              <button type="button"
                onClick={() => mDispatch({ type: 'NAV_CRUMB', idx })}
                className={cn('hover:text-foreground transition-colors text-xs', idx === ms.crumbs.length - 1 ? 'text-foreground font-medium' : 'text-muted-foreground')}
              >
                {crumb.name}
              </button>
            </div>
          ))}
        </nav>
        <div className="min-h-[160px] max-h-[260px] overflow-auto rounded-lg border divide-y">
          {ms.loading && <div className="flex items-center justify-center h-20"><Loader2 className="size-5 animate-spin text-muted-foreground" /></div>}
          {!ms.loading && ms.folders.length === 0 && (
            <p className="text-sm text-muted-foreground text-center py-8">{t.noFolders}</p>
          )}
          {!ms.loading && ms.folders.map(folder => (
            <button type="button"
              key={folder.id}
              className="w-full flex items-center gap-2 px-3 py-2.5 hover:bg-accent transition-colors text-sm text-left"
              onClick={() => mDispatch({ type: 'OPEN_FOLDER', crumb: { id: folder.id, name: folder.name } })}
            >
              <Folder className="size-4 text-yellow-400 shrink-0" />
              <span className="truncate">{folder.name}</span>
              <ChevronRight className="size-3 text-muted-foreground ml-auto shrink-0" />
            </button>
          ))}
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>{t.cancel}</Button>
          <Button size="sm" onClick={handleMove}>
            <FolderInput className="size-3.5 mr-1" />{t.moveHere}
          </Button>
        </div>
      </div>
    </div>
  )
}

/* ── UploadTasksPanel ───────────────────────────────────────── */

interface UploadTasksPanelProps {
  tasks: UploadTask[]
  t: Translations
  onClear: () => void
}

function UploadTasksPanel({ tasks, t, onClear }: UploadTasksPanelProps) {
  if (tasks.length === 0) return null
  const allDone = tasks.every(task => task.done)
  const pendingCount = tasks.filter(task => !task.done).length
  return (
    <div className="fixed bottom-4 right-4 z-[100] w-80 bg-card border rounded-xl shadow-2xl overflow-hidden">
      <div className="flex items-center justify-between px-3 py-2 border-b bg-muted/50">
        <span className="text-xs font-medium">{allDone ? t.uploadDone : t.uploadProgress(pendingCount)}</span>
        {allDone && <button type="button" onClick={onClear} className="p-0.5 rounded hover:bg-accent"><X className="size-3.5" /></button>}
      </div>
      <div className="max-h-48 overflow-auto divide-y">
        {tasks.map(task => (
          <div key={task.id} className="px-3 py-2 flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2">
              <span className="text-xs truncate flex-1">{task.name}</span>
              {task.done && !task.error && <span className="text-[10px] text-green-500 shrink-0">✓</span>}
              {task.error && <span className="text-[10px] text-destructive shrink-0">✗</span>}
            </div>
            {!task.done && <Progress value={task.progress} className="h-1" />}
            {task.error && <span className="text-[10px] text-destructive">{task.error}</span>}
          </div>
        ))}
      </div>
    </div>
  )
}

/* ── BulkActionBar ──────────────────────────────────────────── */

interface BulkBarProps {
  count: number
  onDelete: () => void
  onClear: () => void
  onSelectAll: () => void
  total: number
  t: Translations
}

function BulkActionBar({ count, onDelete, onClear, onSelectAll, total, t }: BulkBarProps) {
  return (
    <div className="flex items-center gap-3 px-4 py-2.5 rounded-xl bg-primary/10 border border-primary/30 text-sm">
      <span className="font-medium text-primary">{t.selected(count)}</span>
      {count < total && (
        <button type="button" onClick={onSelectAll} className="text-muted-foreground hover:text-foreground underline text-xs">
          {t.selectAll(total)}
        </button>
      )}
      <div className="flex-1" />
      <Button variant="destructive" size="sm" onClick={onDelete}>
        <Trash2 className="size-3.5 mr-1" />{t.delete}
      </Button>
      <Button variant="outline" size="sm" onClick={onClear}>
        <X className="size-3.5 mr-1" />{t.deselect}
      </Button>
    </div>
  )
}

/* ── ShareUrlModal ──────────────────────────────────────────── */

interface ShareUrlModalProps {
  url: string  // empty string = loading
  t: Translations
  onClose: () => void
}

function ShareUrlModal({ url, t, onClose }: ShareUrlModalProps) {
  const loading = !url
  const handleCopy = useCallback(async () => {
    if (!url) return
    await navigator.clipboard.writeText(url)
    toast.success(t.linkCopied)
  }, [url, t.linkCopied])

  return (
    <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/50" role="dialog" aria-modal="true" aria-label={t.shareDialogTitle}>
      <div className="bg-card rounded-xl border p-5 w-[480px] space-y-4 shadow-2xl">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">{t.shareDialogTitle}</h3>
          <button type="button" onClick={onClose} aria-label={t.close}><X className="size-4" /></button>
        </div>
        {loading ? (
          <div className="flex items-center justify-center py-4">
            <Loader2 className="size-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <input aria-label="Поле ввода" readOnly className="w-full border rounded-md px-3 py-2 text-xs bg-muted font-mono" value={url} />
        )}
        <div className="flex gap-2">
          <Button className="flex-1" onClick={handleCopy} disabled={loading}>
            <Copy className="size-4 mr-2" />{t.copyLink}
          </Button>
          <Button variant="outline" onClick={() => window.open(url, '_blank', 'noopener,noreferrer')} disabled={loading}>
            <ExternalLink className="size-4 mr-1" />{t.open}
          </Button>
        </div>
      </div>
    </div>
  )
}

/* ── FileCard (Grid) ────────────────────────────────────────── */

interface CardProps {
  item: FileItem
  selected: boolean
  renameId: string | null
  renameName: string
  ru: boolean
  t: Translations
  onCtrlClick: () => void
  onRenameChange: (v: string) => void
  onRenameConfirm: () => void
  onOpenFolder: () => void
  onPreview: () => void
  onContextMenu: (x: number, y: number) => void
  onStartRename: () => void
}

function FileCard({ item, selected, renameId, renameName, ru, t, onCtrlClick, onRenameChange, onRenameConfirm, onOpenFolder, onPreview, onContextMenu, onStartRename }: CardProps) {
  const isRenaming = renameId === item.id
  const inputRefCb = useCallback((el: HTMLInputElement | null) => { if (el && isRenaming) el.focus() }, [isRenaming])

  const handleClick = useCallback((e: React.MouseEvent) => {
    if (e.ctrlKey || e.metaKey) { onCtrlClick(); return }
    if (item.is_folder) onOpenFolder()
    else onPreview()
  }, [item.is_folder, onCtrlClick, onOpenFolder, onPreview])

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter') { if (item.is_folder) onOpenFolder(); else onPreview() }
    if (e.key === ' ') onCtrlClick()
  }, [item.is_folder, onCtrlClick, onOpenFolder, onPreview])

  return (
    <div
      role="button"
      tabIndex={0}
      className={cn('group relative flex flex-col items-center gap-2 p-3 rounded-xl border transition-colors select-none cursor-pointer',
        selected ? 'border-primary bg-primary/10' : 'border-transparent hover:border-primary/40 hover:bg-accent/50',
      )}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      onContextMenu={e => { e.preventDefault(); onContextMenu(e.clientX, e.clientY) }}
    >
      <div className="relative">
        <FileIcon mime={item.mime_type} isFolder={item.is_folder} className="size-10" />
        {selected && (
          <CheckSquare className="absolute -top-1.5 -left-1.5 size-4 text-primary fill-primary" />
        )}
      </div>
      {isRenaming ? (
        <input aria-label="Поле ввода"
          ref={inputRefCb}
          className="w-full text-xs text-center border rounded px-1 bg-background"
          value={renameName}
          onChange={e => onRenameChange(e.target.value)}
          onBlur={onRenameConfirm}
          onKeyDown={e => { if (e.key === 'Enter') onRenameConfirm() }}
          onClick={e => e.stopPropagation()}
        />
      ) : (
        <p
          role="button"
          tabIndex={-1}
          className="text-xs text-center line-clamp-2 leading-tight"
          onDoubleClick={e => { e.stopPropagation(); onStartRename() }}
          onKeyDown={e => { if (e.key === 'F2' || e.key === 'Enter') onStartRename() }}
        >{item.name}</p>
      )}
      {!item.is_folder && <p className="text-[10px] text-muted-foreground">{formatBytes(item.size, ru)}</p>}
      <button type="button"
        className="absolute top-1 right-1 opacity-0 group-hover:opacity-100 p-0.5 rounded hover:bg-accent transition-opacity"
        onClick={e => { e.stopPropagation(); onContextMenu(e.clientX, e.clientY) }}
        aria-label={t.menuLabel}
      >
        <MoreVertical className="size-3.5 text-muted-foreground" />
      </button>
    </div>
  )
}

/* ── GridView ───────────────────────────────────────────────── */

interface ViewProps {
  files: FileItem[]
  selected: string[]
  renameId: string | null
  renameName: string
  ru: boolean
  t: Translations
  onCtrlClick: (id: string) => void
  onRenameChange: (v: string) => void
  onRenameConfirm: () => void
  onOpenFolder: (item: FileItem) => void
  onPreview: (item: FileItem) => void
  onContextMenu: (menu: ContextMenuState) => void
  onStartRename: (id: string) => void
}

function GridView(props: ViewProps) {
  return (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-3">
      {props.files.map(item => (
        <FileCard
          key={item.id}
          item={item}
          selected={props.selected.includes(item.id)}
          renameId={props.renameId}
          renameName={props.renameName}
          ru={props.ru}
          t={props.t}
          onCtrlClick={() => props.onCtrlClick(item.id)}
          onRenameChange={props.onRenameChange}
          onRenameConfirm={props.onRenameConfirm}
          onOpenFolder={() => props.onOpenFolder(item)}
          onPreview={() => props.onPreview(item)}
          onContextMenu={(x, y) => props.onContextMenu({ x, y, file: item })}
          onStartRename={() => props.onStartRename(item.id)}
        />
      ))}
    </div>
  )
}

/* ── ListView ───────────────────────────────────────────────── */

function ListRow({ item, selected, renameId, renameName, ru, t, onCtrlClick, onRenameChange, onRenameConfirm, onOpenFolder, onPreview, onContextMenu, onStartRename }: ViewProps & { item: FileItem }) {
  const isRenaming = renameId === item.id
  const inputRefCb = useCallback((el: HTMLInputElement | null) => { if (el && isRenaming) el.focus() }, [isRenaming])

  const handleClick = useCallback((e: React.MouseEvent) => {
    if (e.ctrlKey || e.metaKey) { onCtrlClick(item.id); return }
    if (item.is_folder) onOpenFolder(item); else onPreview(item)
  }, [item, onCtrlClick, onOpenFolder, onPreview])

  const handleKeyDown = useCallback((e: React.KeyboardEvent) => {
    if (e.key === 'Enter') { if (item.is_folder) onOpenFolder(item); else onPreview(item) }
    if (e.key === ' ') onCtrlClick(item.id)
  }, [item, onCtrlClick, onOpenFolder, onPreview])

  return (
    <tr
      className={cn('border-b last:border-0 transition-colors cursor-pointer group', selected ? 'bg-primary/10' : 'hover:bg-accent/50')}
      tabIndex={0}
      onClick={handleClick}
      onKeyDown={handleKeyDown}
      onContextMenu={e => { e.preventDefault(); onContextMenu({ x: e.clientX, y: e.clientY, file: item }) }}
    >
      <td className="py-2 pl-3 w-8">
        {selected && (
          <CheckSquare className="size-4 text-primary fill-primary" />
        )}
      </td>
      <td className="p-2">
        <div className="flex items-center gap-2">
          <FileIcon mime={item.mime_type} isFolder={item.is_folder} className="size-5 shrink-0" />
          {isRenaming ? (
            <input aria-label="Поле ввода"
              ref={inputRefCb}
              className="border rounded px-1 text-sm bg-background flex-1"
              value={renameName}
              onChange={e => onRenameChange(e.target.value)}
              onBlur={onRenameConfirm}
              onKeyDown={e => { if (e.key === 'Enter') onRenameConfirm() }}
              onClick={e => e.stopPropagation()}
            />
          ) : (
            <span
              role="button"
              tabIndex={-1}
              className="truncate max-w-[260px]"
              onDoubleClick={e => { e.stopPropagation(); onStartRename(item.id) }}
              onKeyDown={e => { if (e.key === 'F2' || e.key === 'Enter') onStartRename(item.id) }}
            >{item.name}</span>
          )}
        </div>
      </td>
      <td className="py-2 px-3 text-right text-muted-foreground text-xs">{item.is_folder ? '—' : formatBytes(item.size, ru)}</td>
      <td className="py-2 px-3 text-right text-muted-foreground text-xs">{formatDate(item.created_at)}</td>
      <td className="py-2 pr-2 text-right">
        <button type="button"
          className="opacity-0 group-hover:opacity-100 p-1 rounded hover:bg-accent transition-opacity"
          aria-label={t.menuLabel}
          onClick={e => { e.stopPropagation(); onContextMenu({ x: e.clientX, y: e.clientY, file: item }) }}
        >
          <MoreVertical className="size-4 text-muted-foreground" />
        </button>
      </td>
    </tr>
  )
}

function ListView(props: ViewProps) {
  return (
    <table className="w-full text-sm">
      <thead>
        <tr className="border-b text-muted-foreground text-xs">
          <th className="w-8 py-2 pl-3" aria-label="Тип" />
          <th className="text-left p-2 font-medium">{props.t.name}</th>
          <th className="text-right py-2 px-3 font-medium">{props.t.size}</th>
          <th className="text-right py-2 px-3 font-medium">{props.t.date}</th>
          <th className="w-8" aria-label="Действия" />
        </tr>
      </thead>
      <tbody>
        {props.files.map(item => <ListRow key={item.id} item={item} {...props} />)}
      </tbody>
    </table>
  )
}

/* ── CtxItem ────────────────────────────────────────────────── */

function CtxItem({ icon, label, onClick, className }: { icon: React.ReactNode; label: string; onClick: () => void; className?: string }) {
  return (
    <button type="button" onClick={onClick} className={cn('w-full flex items-center gap-2.5 px-3 py-2 hover:bg-accent transition-colors text-left text-sm', className)}>
      {icon}{label}
    </button>
  )
}

/* ── Main Component ─────────────────────────────────────────── */

export default function StudentPortfolio() {
  const { token, language } = useAppStore()
  const ru = language === 'ru'
  const t = buildTranslations(ru)
  const [s, dispatch] = useReducer(reducer, INITIAL)
  const [consentAccepted, setConsentAccepted] = useState<boolean | null>(null)
  const [consentDialogOpen, setConsentDialogOpen] = useState(false)
  const [pendingAction, setPendingAction] = useState<'upload' | 'folder' | null>(null)
  const [consentSaving, setConsentSaving] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const contextMenuRef = useRef<HTMLDivElement>(null)
  const folderNameInputRef = useRef<HTMLInputElement>(null)
  const authHeaders = token ? { Authorization: `Bearer ${token}` } : {}

  const currentFolderId = s.crumbs[s.crumbs.length - 1].id

  /* ── Context menu close ──────────────────────────────────── */
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (contextMenuRef.current && !contextMenuRef.current.contains(e.target as Node)) {
        dispatch({ type: 'SET_CONTEXT', menu: null })
      }
    }
    document.addEventListener('mousedown', close)
    return () => document.removeEventListener('mousedown', close)
  }, [])

  useEffect(() => {
    if (!s.newFolderOpen) return
    const t = setTimeout(() => folderNameInputRef.current?.focus(), 30)
    return () => clearTimeout(t)
  }, [s.newFolderOpen])

  /* ── Data fetching ───────────────────────────────────────── */
  const loadFiles = useCallback(async () => {
    dispatch({ type: 'SET_LOADING', loading: true })
    try {
      const qs = currentFolderId ? `?parent_id=${currentFolderId}` : ''
      const res = await fetch(`/api/student/portfolio/list${qs}`, { headers: authHeaders })
      if (!res.ok) throw new Error()
      dispatch({ type: 'SET_FILES', files: await res.json() })
    } catch {
      toast.error(t.errorUploadFiles)
      dispatch({ type: 'SET_LOADING', loading: false })
    }
  }, [currentFolderId, token])

  const loadStats = useCallback(async () => {
    try {
      const res = await fetch('/api/student/portfolio/storage-stats', { headers: authHeaders })
      if (res.ok) dispatch({ type: 'SET_STATS', stats: await res.json() })
    } catch { /* ignore */ }
  }, [token])

  const loadConsent = useCallback(async () => {
    if (!token) return
    try {
      const res = await fetch('/api/student/portfolio/consent', { headers: authHeaders })
      if (res.ok) {
        const data = await res.json()
        setConsentAccepted(!!data.accepted)
      }
    } catch { /* ignore */ }
  }, [token])

  useEffect(() => { loadFiles(); loadStats(); loadConsent() }, [loadFiles, loadStats, loadConsent])

  const acceptConsent = useCallback(async () => {
    if (!token || consentSaving) return
    setConsentSaving(true)
    try {
      const res = await fetch('/api/student/portfolio/consent', { method: 'POST', headers: authHeaders })
      if (res.ok) {
        setConsentAccepted(true)
        setConsentDialogOpen(false)
        const action = pendingAction
        setPendingAction(null)
        if (action === 'upload') setTimeout(() => fileInputRef.current?.click(), 0)
        else if (action === 'folder') dispatch({ type: 'SET_FOLDER_DIALOG', open: true })
        toast.success(ru ? 'Согласие принято' : 'Consent accepted')
      } else {
        toast.error(ru ? 'Не удалось сохранить согласие' : 'Failed to save consent')
      }
    } catch {
      toast.error(ru ? 'Ошибка сети' : 'Network error')
    } finally {
      setConsentSaving(false)
    }
  }, [token, consentSaving, pendingAction, ru])

  const handleUploadClick = useCallback(() => {
    if (consentAccepted) fileInputRef.current?.click()
    else { setPendingAction('upload'); setConsentDialogOpen(true) }
  }, [consentAccepted])

  const handleNewFolderClick = useCallback(() => {
    if (consentAccepted) dispatch({ type: 'SET_FOLDER_DIALOG', open: true })
    else { setPendingAction('folder'); setConsentDialogOpen(true) }
  }, [consentAccepted])

  /* ── Upload ──────────────────────────────────────────────── */
  const uploadFiles = useCallback(async (fileList: FileList | null) => {
    if (!fileList?.length) return
    const tasks: UploadTask[] = Array.from(fileList).map(f => ({
      id: Math.random().toString(36).slice(2), name: f.name, progress: 0, done: false, error: null,
    }))
    dispatch({ type: 'SET_UPLOAD_TASKS', tasks })
    const onProgress = (id: string, progress: number, done: boolean, error: string | null) => {
      dispatch({ type: 'UPDATE_UPLOAD_TASK', id, progress, done, error })
    }
    let ok = 0
    for (let i = 0; i < tasks.length; i++) {
      const success = await uploadOneFile(
        fileList[i], tasks[i].id, currentFolderId, token,
        t.errorLoading, t.errorNetwork, onProgress,
      )
      if (success) ok++
    }
    if (ok > 0) { toast.success(t.uploadedCount(ok)); loadFiles(); loadStats() }
  }, [currentFolderId, token, loadFiles, loadStats, t.errorLoading, t.errorNetwork, t.uploadedCount])

  /* ── Create folder ───────────────────────────────────────── */
  const createFolder = useCallback(async () => {
    const name = s.newFolderName.trim()
    if (!name) return
    try {
      const res = await fetch('/api/student/portfolio/folder', {
        method: 'POST', headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, parent_id: currentFolderId }),
      })
      if (!res.ok) throw new Error()
      dispatch({ type: 'SET_FOLDER_DIALOG', open: false })
      loadFiles()
    } catch { toast.error(t.errorCreateFolder) }
  }, [s.newFolderName, currentFolderId, token, loadFiles, t.errorCreateFolder])

  /* ── Rename ──────────────────────────────────────────────── */
  const confirmRename = useCallback(async () => {
    if (!s.renameId || !s.renameName.trim()) { dispatch({ type: 'SET_RENAME_ID', id: null }); return }
    try {
      const res = await fetch(`/api/student/portfolio/${s.renameId}`, {
        method: 'PATCH', headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ name: s.renameName.trim() }),
      })
      if (!res.ok) throw new Error()
      loadFiles()
    } catch { toast.error(t.errorRename) }
    dispatch({ type: 'SET_RENAME_ID', id: null })
  }, [s.renameId, s.renameName, token, loadFiles, t.errorRename])

  /* ── Delete ──────────────────────────────────────────────── */
  const deleteItem = useCallback(async (item: FileItem) => {
    dispatch({ type: 'SET_CONTEXT', menu: null })
    if (!confirm(`${t.delete} "${item.name}"?`)) return
    try {
      const res = await fetch(`/api/student/portfolio/${item.id}`, { method: 'DELETE', headers: authHeaders })
      if (!res.ok) throw new Error()
      toast.success(t.deleted)
      loadFiles(); loadStats()
    } catch { toast.error(t.errorDelete) }
  }, [token, loadFiles, loadStats, t.delete, t.deleted, t.errorDelete])

  /* ── Bulk delete ─────────────────────────────────────────── */
  const bulkDelete = useCallback(async () => {
    if (!s.selected.length || !confirm(`${t.delete} ${s.selected.length}?`)) return
    try {
      const res = await fetch('/api/student/portfolio/bulk-delete', {
        method: 'POST', headers: { ...authHeaders, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ids: s.selected }),
      })
      if (!res.ok) throw new Error()
      toast.success(`${t.deleted}: ${s.selected.length}`)
      loadFiles(); loadStats()
    } catch { toast.error(t.errorBulkDelete) }
  }, [s.selected, token, loadFiles, loadStats, t.delete, t.deleted, t.errorBulkDelete])

  /* ── Download ────────────────────────────────────────────── */
  const downloadItem = useCallback(async (item: FileItem) => {
    dispatch({ type: 'SET_CONTEXT', menu: null })
    try {
      const url = await fetchDownloadUrl(item.id, token)
      triggerDownload(url, item.name)
    } catch { toast.error(t.errorDownload) }
  }, [token, t.errorDownload])

  /* ── Share ───────────────────────────────────────────────── */
  const shareItem = useCallback(async (item: FileItem) => {
    dispatch({ type: 'SET_CONTEXT', menu: null })
    if (item.short_url) {
      dispatch({ type: 'SET_SHARE_URL', url: item.short_url })
      return
    }
    dispatch({ type: 'SET_SHARE_URL', url: '' })
    try {
      const res = await fetch(`/api/student/portfolio/${item.id}/share`, { method: 'POST', headers: authHeaders })
      if (!res.ok) throw new Error()
      const { url } = await res.json()
      dispatch({ type: 'SET_SHARE_URL', url: url as string })
    } catch {
      dispatch({ type: 'SET_SHARE_URL', url: null })
      toast.error(t.errorShare)
    }
  }, [token, t.errorShare])

  /* ── Render ──────────────────────────────────────────────── */
  const usedPct = s.stats ? Math.min((s.stats.used_bytes / s.stats.limit_bytes) * 100, 100) : 0
  const allFileIds = s.files.flatMap(f => f.is_folder ? [] : [f.id])
  const filteredFiles = s.searchQuery
    ? s.files.filter(f => f.name.toLowerCase().includes(s.searchQuery.toLowerCase()))
    : s.files

  const viewProps: ViewProps = {
    files: filteredFiles,
    selected: s.selected,
    renameId: s.renameId,
    renameName: s.renameName,
    ru,
    t,
    onCtrlClick: id => dispatch({ type: 'TOGGLE_SELECT', id }),
    onRenameChange: n => dispatch({ type: 'SET_RENAME_NAME', name: n }),
    onRenameConfirm: confirmRename,
    onOpenFolder: item => dispatch({ type: 'OPEN_FOLDER', crumb: { id: item.id, name: item.name } }),
    onPreview: item => dispatch({ type: 'SET_PREVIEW', file: item }),
    onContextMenu: menu => dispatch({ type: 'SET_CONTEXT', menu }),
    onStartRename: id => dispatch({ type: 'SET_RENAME_ID', id }),
  }

  return (
    <div className="space-y-5">
      <FileHeader
        stats={s.stats}
        usedPct={usedPct}
        viewMode={s.viewMode}
        uploading={s.uploadTasks.some(task => !task.done)}
        searchQuery={s.searchQuery}
        ru={ru}
        t={t}
        onNewFolder={handleNewFolderClick}
        onUpload={handleUploadClick}
        onViewMode={m => dispatch({ type: 'SET_VIEW', viewMode: m })}
        onSearch={q => dispatch({ type: 'SET_SEARCH', query: q })}
      />

      {s.selected.length > 0 && (
        <BulkActionBar
          count={s.selected.length}
          total={allFileIds.length}
          t={t}
          onDelete={bulkDelete}
          onClear={() => dispatch({ type: 'CLEAR_SELECT' })}
          onSelectAll={() => dispatch({ type: 'SELECT_ALL', ids: allFileIds })}
        />
      )}

      <Breadcrumbs crumbs={s.crumbs.map((c, i) => i === 0 ? { ...c, name: t.filesLabel } : c)} onNav={idx => dispatch({ type: 'NAV_CRUMB', idx })} />

      {s.searchQuery && (
        <p className="text-xs text-muted-foreground">
          {t.foundCount(filteredFiles.length, s.files.length)}
        </p>
      )}

      {s.newFolderOpen && (
        <NewFolderDialog
          name={s.newFolderName}
          inputRef={folderNameInputRef}
          t={t}
          onNameChange={n => dispatch({ type: 'SET_FOLDER_NAME', name: n })}
          onCreate={createFolder}
          onClose={() => dispatch({ type: 'SET_FOLDER_DIALOG', open: false })}
        />
      )}

      <input aria-label="Выбор файла" ref={fileInputRef} type="file" multiple className="hidden" onChange={e => uploadFiles(e.target.files)} />

      {consentDialogOpen && (
        <ConsentDialog
          ru={ru}
          saving={consentSaving}
          onAccept={acceptConsent}
          onCancel={() => { setConsentDialogOpen(false); setPendingAction(null) }}
        />
      )}

      <DropZone
        dragOver={s.dragOver}
        label={t.dropZoneLabel}
        onDragOver={() => dispatch({ type: 'SET_DRAG', dragOver: true })}
        onDragLeave={() => dispatch({ type: 'SET_DRAG', dragOver: false })}
        onDrop={fl => { dispatch({ type: 'SET_DRAG', dragOver: false }); uploadFiles(fl) }}
      >
        {s.loading ? (
          <div className="h-48 flex items-center justify-center"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>
        ) : filteredFiles.length === 0 ? (
          <div className="h-48 flex flex-col items-center justify-center text-muted-foreground gap-2">
            <Upload className="size-10 opacity-30" />
            <p className="text-sm">{s.searchQuery ? t.nothingFound : t.dropHint}</p>
          </div>
        ) : s.viewMode === 'grid' ? (
          <GridView {...viewProps} />
        ) : (
          <ListView {...viewProps} />
        )}
      </DropZone>

      {s.contextMenu && (
        <div
          ref={contextMenuRef}
          className="fixed z-50 bg-card border rounded-xl shadow-xl py-1.5 min-w-[190px]"
          style={{ top: s.contextMenu.y, left: s.contextMenu.x }}
        >
          {!s.contextMenu.file.is_folder && (
            <>
              <CtxItem icon={<Eye className="size-4" />} label={t.preview} onClick={() => dispatch({ type: 'SET_PREVIEW', file: s.contextMenu!.file })} />
              <CtxItem icon={<Download className="size-4" />} label={t.download} onClick={() => downloadItem(s.contextMenu!.file)} />
              <CtxItem icon={<Share2 className="size-4" />} label={t.share} onClick={() => shareItem(s.contextMenu!.file)} />
              <div className="h-px bg-border mx-2 my-1" />
            </>
          )}
          <CtxItem icon={<FolderInput className="size-4" />} label={t.move} onClick={() => dispatch({ type: 'SET_MOVING', file: s.contextMenu!.file })} />
          <CtxItem icon={<Pencil className="size-4" />} label={t.rename}
            onClick={() => dispatch({ type: 'SET_RENAME_ID', id: s.contextMenu!.file.id })} />
          <div className="h-px bg-border mx-2 my-1" />
          <CtxItem icon={<Trash2 className="size-4 text-destructive" />} label={t.delete}
            className="text-destructive" onClick={() => deleteItem(s.contextMenu!.file)} />
        </div>
      )}

      {s.previewFile && (
        <FilePreviewModal
          file={s.previewFile}
          token={token}
          t={t}
          ru={ru}
          onClose={() => dispatch({ type: 'SET_PREVIEW', file: null })}
          onDownload={() => downloadItem(s.previewFile!)}
        />
      )}

      {s.movingFile && (
        <MoveFolderDialog
          file={s.movingFile}
          token={token}
          t={t}
          onClose={() => dispatch({ type: 'SET_MOVING', file: null })}
          onMoved={() => { loadFiles(); loadStats() }}
        />
      )}

      {s.shareUrl !== null && <ShareUrlModal url={s.shareUrl} t={t} onClose={() => dispatch({ type: 'SET_SHARE_URL', url: null })} />}

      <UploadTasksPanel tasks={s.uploadTasks} t={t} onClear={() => dispatch({ type: 'CLEAR_UPLOAD_TASKS' })} />
    </div>
  )
}

/* ── Layout sub-components ──────────────────────────────────── */

interface FileHeaderProps {
  stats: StorageStats | null; usedPct: number; viewMode: 'grid' | 'list'
  uploading: boolean; searchQuery: string; ru: boolean; t: Translations
  onNewFolder: () => void; onUpload: () => void; onViewMode: (m: 'grid' | 'list') => void
  onSearch: (q: string) => void
}

function FileHeader({ stats, usedPct, viewMode, uploading, searchQuery, ru, t, onNewFolder, onUpload, onViewMode, onSearch }: FileHeaderProps) {
  return (
    <div className="space-y-3">
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2">
            <HardDrive className="size-6 text-muted-foreground" />{t.pageTitle}
          </h1>
          {stats && (
            <p className="text-sm text-muted-foreground mt-1">
              {t.storageInfo(formatBytes(stats.used_bytes, ru), formatBytes(stats.limit_bytes, ru), stats.file_count)}
            </p>
          )}
        </div>
        <div className="flex items-center gap-2 flex-wrap">
          <div className="relative">
            <Search className="absolute left-2.5 top-1/2 -translate-y-1/2 size-3.5 text-muted-foreground pointer-events-none" />
            <input
              type="search"
              aria-label="Поиск"
              placeholder={t.searchPlaceholder}
              value={searchQuery}
              onChange={e => onSearch(e.target.value)}
              className="pl-8 pr-3 py-1.5 text-sm border rounded-md bg-background w-44 focus:outline-none focus:ring-1 focus:ring-ring"
            />
          </div>
          <Button variant="outline" size="sm" onClick={onNewFolder}><Plus className="size-4 mr-1" />{t.folder}</Button>
          <Button size="sm" onClick={onUpload} disabled={uploading}>
            {uploading ? <Loader2 className="size-4 mr-1 animate-spin" /> : <Upload className="size-4 mr-1" />}{t.upload}
          </Button>
          <div className="flex border rounded-md overflow-hidden">
            <button type="button" onClick={() => onViewMode('grid')} className={cn('p-1.5 transition-colors', viewMode === 'grid' ? 'bg-primary text-primary-foreground' : 'hover:bg-accent')} aria-label={t.grid}><LayoutGrid className="size-4" /></button>
            <button type="button" onClick={() => onViewMode('list')} className={cn('p-1.5 transition-colors', viewMode === 'list' ? 'bg-primary text-primary-foreground' : 'hover:bg-accent')} aria-label={t.list}><List className="size-4" /></button>
          </div>
        </div>
      </div>
      {stats && <Progress value={usedPct} className="h-1.5" />}
    </div>
  )
}

function Breadcrumbs({ crumbs, onNav }: { crumbs: Crumb[]; onNav: (idx: number) => void }) {
  return (
    <nav className="flex items-center gap-1 text-sm flex-wrap">
      {crumbs.map((crumb, idx) => (
        <div key={crumb.key} className="flex items-center gap-1">
          {idx > 0 && <ChevronRight className="size-3.5 text-muted-foreground" />}
          <button type="button" onClick={() => onNav(idx)} className={cn('hover:text-foreground transition-colors', idx === crumbs.length - 1 ? 'text-foreground font-medium' : 'text-muted-foreground')}>
            {idx === 0 && <FolderOpen className="size-4 inline mr-1 -mt-0.5" />}
            {crumb.name}
          </button>
        </div>
      ))}
    </nav>
  )
}

interface NewFolderDialogProps {
  name: string; inputRef: React.RefObject<HTMLInputElement | null>
  t: Translations
  onNameChange: (n: string) => void; onCreate: () => void; onClose: () => void
}

function NewFolderDialog({ name, inputRef, t, onNameChange, onCreate, onClose }: NewFolderDialogProps) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50">
      <div className="bg-card rounded-xl border p-5 w-80 space-y-4 shadow-xl">
        <div className="flex items-center justify-between">
          <h3 className="font-semibold">{t.newFolder}</h3>
          <button type="button" onClick={onClose} aria-label={t.close}><X className="size-4" /></button>
        </div>
        <input aria-label="Поле ввода"
          ref={inputRef}
          className="w-full border rounded-md px-3 py-2 text-sm bg-background"
          placeholder={t.folderNamePlaceholder}
          value={name}
          onChange={e => onNameChange(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') onCreate(); if (e.key === 'Escape') onClose() }}
        />
        <div className="flex justify-end gap-2">
          <Button variant="outline" size="sm" onClick={onClose}>{t.cancel}</Button>
          <Button size="sm" onClick={onCreate}>{t.create}</Button>
        </div>
      </div>
    </div>
  )
}

interface DropZoneProps {
  dragOver: boolean; label: string; onDragOver: () => void
  onDragLeave: () => void; onDrop: (files: FileList) => void; children: React.ReactNode
}

function DropZone({ dragOver, label, onDragOver, onDragLeave, onDrop, children }: DropZoneProps) {
  return (
    <div
      role="region"
      aria-label={label}
      className={cn('min-h-[300px] rounded-xl border-2 border-dashed transition-colors p-2', dragOver ? 'border-primary bg-primary/5' : 'border-transparent')}
      onDragOver={e => { e.preventDefault(); onDragOver() }}
      onDragLeave={onDragLeave}
      onDrop={e => { e.preventDefault(); onDrop(e.dataTransfer.files) }}
    >
      {children}
    </div>
  )
}

/* ── Consent Dialog ─────────────────────────────────────────── */

function ConsentDialog({ ru, saving, onAccept, onCancel }: {
  ru: boolean
  saving: boolean
  onAccept: () => void
  onCancel: () => void
}) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
      <div className="bg-card rounded-lg shadow-xl max-w-md w-full p-6 space-y-4">
        <h3 className="text-lg font-semibold">
          {ru ? 'Согласие на показ портфолио' : 'Portfolio visibility consent'}
        </h3>
        <p className="text-sm text-muted-foreground leading-relaxed">
          {ru
            ? 'Загружая файлы в портфолио, вы соглашаетесь с тем, что работодатели и администраторы платформы смогут просматривать и скачивать ваши файлы для оценки кандидатуры. Без согласия загрузка невозможна.'
            : 'By uploading files to your portfolio you agree that employers and platform admins will be able to view and download them to evaluate your candidacy. Uploading is not possible without consent.'}
        </p>
        <div className="flex gap-2 justify-end pt-2">
          <Button variant="outline" onClick={onCancel} disabled={saving}>
            {ru ? 'Отмена' : 'Cancel'}
          </Button>
          <Button onClick={onAccept} disabled={saving}>
            {saving ? (ru ? 'Сохранение...' : 'Saving...') : (ru ? 'Принимаю' : 'Accept')}
          </Button>
        </div>
      </div>
    </div>
  )
}
