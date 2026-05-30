import { useReducer, useRef, useState } from 'react'
import { File as FileIcon, Image as ImageIcon, Loader2, Trash2, Upload } from 'lucide-react'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { Textarea } from '@/src/components/ui/textarea'
import { sideJobApi, SubmissionAttachmentInput, SideJobAttachment } from '@/src/lib/sideJobApi'
import { toast } from 'sonner'

interface Props {
  jobId: string
  onSubmitted: () => void
}

interface DraftRow {
  key: string
  data: SubmissionAttachmentInput
}

let _seq = 0
function nextKey(): string {
  _seq += 1
  return `att-${_seq}`
}


function deduceKind(mime: string): SideJobAttachment['kind'] {
  if (mime.startsWith('image/')) return 'photo'
  if (mime === 'application/pdf') return 'document'
  if (mime.includes('spreadsheet') || mime.includes('excel') || mime === 'text/csv') return 'calculation'
  if (mime.includes('dwg') || mime.includes('autocad')) return 'drawing'
  return 'other'
}


function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`
  return `${(bytes / 1024 / 1024).toFixed(1)} МБ`
}


function AttachmentRow({ row, onRemove }: { row: DraftRow; onRemove: () => void }) {
  const isImage = row.data.mime.startsWith('image/')
  const Icon = isImage ? ImageIcon : FileIcon
  return (
    <div className="flex items-center gap-2 rounded border bg-muted/30 px-2 py-1.5 text-sm">
      <Icon className="size-4 text-muted-foreground shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="truncate font-medium">{row.data.filename}</p>
        <p className="text-xs text-muted-foreground">
          {row.data.mime} · {formatBytes(row.data.size_bytes)} · {row.data.kind}
        </p>
      </div>
      <Button type="button" variant="ghost" size="sm" onClick={onRemove}>
        <Trash2 className="size-3.5" />
      </Button>
    </div>
  )
}


function DropZone({ onFiles, busy }: { onFiles: (files: File[]) => void; busy: boolean }) {
  const [drag, setDrag] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  const handleFiles = (files: FileList | null) => {
    if (!files || files.length === 0) return
    onFiles(Array.from(files))
  }

  return (
    <button
      type="button"
      onDragOver={e => { e.preventDefault(); setDrag(true) }}
      onDragLeave={() => setDrag(false)}
      onDrop={e => { e.preventDefault(); setDrag(false); handleFiles(e.dataTransfer.files) }}
      onClick={() => inputRef.current?.click()}
      className={`block w-full rounded-lg border-2 border-dashed p-6 text-center cursor-pointer transition-colors ${
        drag ? 'border-primary bg-primary/5' : 'border-muted-foreground/30 hover:border-muted-foreground/50'
      }`}
    >
      <Upload className="size-6 mx-auto mb-2 text-muted-foreground" />
      <p className="text-sm font-medium">
        {busy ? 'Загрузка…' : 'Перетащите файлы или нажмите для выбора'}
      </p>
      <p className="text-xs text-muted-foreground mt-1">До 25 МБ на файл</p>
      <input aria-label="Выбор файла"
        ref={inputRef}
        type="file"
        multiple
        className="hidden"
        onChange={e => handleFiles(e.target.files)}
      />
    </button>
  )
}


interface FormState {
  summary: string
  time: string
  rows: DraftRow[]
  uploading: boolean
  busy: boolean
}

type FormAction =
  | { type: 'set'; field: 'summary' | 'time'; value: string }
  | { type: 'rows'; rows: DraftRow[] }
  | { type: 'addRow'; row: DraftRow }
  | { type: 'removeRow'; key: string }
  | { type: 'uploading'; v: boolean }
  | { type: 'busy'; v: boolean }
  | { type: 'reset' }

const INITIAL_FORM: FormState = { summary: '', time: '', rows: [], uploading: false, busy: false }

function formReducer(s: FormState, a: FormAction): FormState {
  switch (a.type) {
    case 'set': return { ...s, [a.field]: a.value }
    case 'rows': return { ...s, rows: a.rows }
    case 'addRow': return { ...s, rows: [...s.rows, a.row] }
    case 'removeRow': return { ...s, rows: s.rows.filter(r => r.key !== a.key) }
    case 'uploading': return { ...s, uploading: a.v }
    case 'busy': return { ...s, busy: a.v }
    case 'reset': return INITIAL_FORM
    default: return s
  }
}

export default function SubmissionDraftEditor({ jobId, onSubmitted }: Props) {
  const [form, dispatch] = useReducer(formReducer, INITIAL_FORM)
  const { summary, time, rows, uploading, busy } = form

  const upload = async (files: File[]) => {
    dispatch({ type: 'uploading', v: true })
    try {
      await Promise.all(files.map(async (f) => {
        const r = await sideJobApi.uploadFile(jobId, f)
        dispatch({
          type: 'addRow',
          row: {
            key: nextKey(),
            data: {
              s3_key: r.s3_key,
              filename: r.filename,
              mime: r.mime,
              size_bytes: r.size_bytes,
              sha256: r.sha256,
              kind: deduceKind(r.mime),
            },
          },
        })
      }))
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка загрузки')
    } finally {
      dispatch({ type: 'uploading', v: false })
    }
  }

  const remove = (key: string) => dispatch({ type: 'removeRow', key })

  async function handleSave(action: 'draft' | 'finalize') {
    dispatch({ type: 'busy', v: true })
    try {
      const payload = {
        summary: summary || null,
        time_spent_minutes: time ? Number(time) : null,
        attachments: rows.map(r => r.data),
      }
      const fn = action === 'draft' ? sideJobApi.saveDraft : sideJobApi.finalize
      await fn(jobId, payload)
      toast.success(action === 'draft' ? 'Черновик сохранён' : 'Работа сдана')
      dispatch({ type: 'reset' })
      onSubmitted()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка')
    } finally {
      dispatch({ type: 'busy', v: false })
    }
  }

  return (
    <div className="rounded-lg border p-4 space-y-3">
      <p className="text-sm font-medium">Сдать работу</p>
      <Textarea
        value={summary}
        onChange={e => dispatch({ type: 'set', field: 'summary', value: e.target.value })}
        rows={3}
        placeholder="Краткое описание выполненной работы (для расчётов — обязательно)"
      />
      <Input
        type="number"
        value={time}
        onChange={e => dispatch({ type: 'set', field: 'time', value: e.target.value })}
        placeholder="Затрачено, минут"
        className="w-44"
      />
      <DropZone onFiles={upload} busy={uploading} />
      {uploading && (
        <p className="text-xs text-muted-foreground flex items-center gap-2">
          <Loader2 className="size-3.5 animate-spin" />Загрузка в S3…
        </p>
      )}
      {rows.length > 0 && (
        <div className="space-y-1">
          {rows.map(r => <AttachmentRow key={r.key} row={r} onRemove={() => remove(r.key)} />)}
        </div>
      )}
      <div className="flex items-center gap-2 pt-1">
        <Button size="sm" variant="outline" onClick={() => handleSave('draft')} disabled={busy || uploading}>
          Сохранить черновик
        </Button>
        <Button size="sm" onClick={() => handleSave('finalize')} disabled={busy || uploading || rows.length === 0}>
          Сдать финал
        </Button>
      </div>
    </div>
  )
}
