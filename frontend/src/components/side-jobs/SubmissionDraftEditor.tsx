import { useState } from 'react'
import { Plus, Trash2, Upload } from 'lucide-react'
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

const KIND_OPTIONS: SideJobAttachment['kind'][] = ['drawing', 'calculation', 'photo', 'document', 'geo', 'other']

let _seq = 0
function nextKey(): string {
  _seq += 1
  return `att-${_seq}`
}

function emptyRow(): DraftRow {
  return {
    key: nextKey(),
    data: { s3_key: '', filename: '', kind: 'document', mime: 'application/pdf', size_bytes: 0 },
  }
}

interface AttachmentEditorProps {
  attachment: SubmissionAttachmentInput
  onChange: (next: SubmissionAttachmentInput) => void
  onRemove: () => void
}

function AttachmentEditor({ attachment, onChange, onRemove }: AttachmentEditorProps) {
  return (
    <div className="rounded border bg-muted/30 p-2 space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <Input
          placeholder="Название файла"
          value={attachment.filename}
          onChange={e => onChange({ ...attachment, filename: e.target.value })}
        />
        <select
          value={attachment.kind}
          onChange={e => onChange({ ...attachment, kind: e.target.value as SideJobAttachment['kind'] })}
          className="rounded-md border border-input bg-background px-3 text-sm"
        >
          {KIND_OPTIONS.map(k => <option key={k} value={k}>{k}</option>)}
        </select>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Input
          placeholder="S3-ключ (например uploads/xyz)"
          value={attachment.s3_key}
          onChange={e => onChange({ ...attachment, s3_key: e.target.value })}
        />
        <Input
          placeholder="MIME (image/jpeg)"
          value={attachment.mime}
          onChange={e => onChange({ ...attachment, mime: e.target.value })}
        />
      </div>
      <div className="flex items-center gap-2">
        <Input
          type="number"
          placeholder="Размер, байт"
          value={attachment.size_bytes || ''}
          onChange={e => onChange({ ...attachment, size_bytes: Number(e.target.value || 0) })}
          className="w-32"
        />
        <Button type="button" variant="ghost" size="sm" onClick={onRemove} className="ml-auto">
          <Trash2 className="w-3.5 h-3.5" />
        </Button>
      </div>
    </div>
  )
}

export default function SubmissionDraftEditor({ jobId, onSubmitted }: Props) {
  const [summary, setSummary] = useState('')
  const [time, setTime] = useState<string>('')
  const [rows, setRows] = useState<DraftRow[]>([emptyRow()])
  const [busy, setBusy] = useState(false)

  const update = (key: string, next: SubmissionAttachmentInput) => {
    setRows(arr => arr.map(r => r.key === key ? { ...r, data: next } : r))
  }
  const remove = (key: string) => setRows(arr => arr.filter(r => r.key !== key))
  const add = () => setRows(arr => [...arr, emptyRow()])

  async function handleSave(action: 'draft' | 'finalize') {
    setBusy(true)
    try {
      const filtered = rows.map(r => r.data).filter(a => a.filename.trim() && a.s3_key.trim())
      const payload = {
        summary: summary || null,
        time_spent_minutes: time ? Number(time) : null,
        attachments: filtered,
      }
      const fn = action === 'draft' ? sideJobApi.saveDraft : sideJobApi.finalize
      await fn(jobId, payload)
      toast.success(action === 'draft' ? 'Черновик сохранён' : 'Работа сдана')
      setSummary(''); setTime(''); setRows([emptyRow()])
      onSubmitted()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-lg border p-4 space-y-3">
      <p className="text-sm font-medium">Сдать работу</p>
      <Textarea
        value={summary}
        onChange={e => setSummary(e.target.value)}
        rows={3}
        placeholder="Краткое описание выполненной работы (для расчётов — обязательно)"
      />
      <Input
        type="number"
        value={time}
        onChange={e => setTime(e.target.value)}
        placeholder="Затрачено, минут"
        className="w-44"
      />
      <div className="space-y-2">
        <p className="text-xs text-muted-foreground">
          Артефакты — пока ввод S3-ключа вручную. В Phase 3 заменится на drag&drop загрузку.
        </p>
        {rows.map(r => (
          <AttachmentEditor
            key={r.key}
            attachment={r.data}
            onChange={n => update(r.key, n)}
            onRemove={() => remove(r.key)}
          />
        ))}
        <Button size="sm" variant="ghost" onClick={add}><Plus className="w-3.5 h-3.5 mr-1" />Добавить файл</Button>
      </div>
      <div className="flex items-center gap-2 pt-1">
        <Button size="sm" variant="outline" onClick={() => handleSave('draft')} disabled={busy}>
          Сохранить черновик
        </Button>
        <Button size="sm" onClick={() => handleSave('finalize')} disabled={busy}>
          <Upload className="w-3.5 h-3.5 mr-1" />Сдать финал
        </Button>
      </div>
    </div>
  )
}
