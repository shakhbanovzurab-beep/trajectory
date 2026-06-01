import { useState } from 'react'
import { Award, Crown, Download, FileText, MapPin, Star } from 'lucide-react'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { sideJobApi, SideJobAttachment, SideJobSubmission } from '@/src/lib/sideJobApi'
import { toast } from 'sonner'

interface Props {
  jobId: string
  submission: SideJobSubmission
  attachments: SideJobAttachment[]
  isEmployer: boolean
  onRefresh: () => void
}

function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} Б`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`
  return `${(bytes / 1024 / 1024).toFixed(1)} МБ`
}

function AttachmentRow({ a }: { a: SideJobAttachment }) {
  const isPhoto = a.kind === 'photo' || a.mime.startsWith('image/')
  const Icon = isPhoto ? MapPin : FileText
  return (
    <div className="flex items-start gap-2 text-xs rounded border bg-background px-2 py-1.5">
      <Icon className="size-3.5 mt-0.5 text-muted-foreground" />
      <div className="flex-1 min-w-0">
        <p className="truncate font-medium">{a.filename}</p>
        <p className="text-muted-foreground">
          {a.mime} · {formatBytes(a.size_bytes)}
          {a.geo && <span> · гео</span>}
          {a.exif && <span> · EXIF</span>}
        </p>
      </div>
      {a.url && (
        <a
          href={a.url}
          target="_blank"
          rel="noopener noreferrer"
          download={a.filename}
          className="shrink-0 inline-flex items-center gap-1 rounded-md border bg-card px-2 py-1 font-medium text-foreground hover:bg-muted transition-colors"
        >
          <Download className="size-3.5" />
          Скачать
        </a>
      )}
    </div>
  )
}

interface ScoreFormProps {
  jobId: string
  submission: SideJobSubmission
  onRefresh: () => void
}

function EmployerActions({ jobId, submission, onRefresh }: ScoreFormProps) {
  const [score, setScore] = useState<number>(submission.score ?? 0)
  const [award, setAward] = useState<string>(submission.award_amount ?? '')
  const [revisionNote, setRevisionNote] = useState('')
  const [busy, setBusy] = useState(false)

  const submitScore = async () => {
    if (score < 1 || score > 10) return toast.error('Оценка от 1 до 10')
    setBusy(true)
    try { await sideJobApi.scoreSubmission(jobId, submission.id, score); onRefresh() }
    catch (e) { toast.error(e instanceof Error ? e.message : 'Ошибка') }
    finally { setBusy(false) }
  }

  const announceWinner = async () => {
    const amount = Number(award)
    if (!amount || amount <= 0) return toast.error('Укажите сумму награды')
    setBusy(true)
    try {
      await sideJobApi.awardSubmission(jobId, submission.id, amount)
      toast.success('Победитель объявлен')
      onRefresh()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Ошибка') }
    finally { setBusy(false) }
  }

  const requestRevision = async () => {
    if (revisionNote.trim().length < 2) return toast.error('Опишите что нужно исправить')
    setBusy(true)
    try {
      await sideJobApi.requestRevision(jobId, submission.id, revisionNote.trim())
      toast.success('Запрос на правки отправлен')
      setRevisionNote('')
      onRefresh()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Ошибка') }
    finally { setBusy(false) }
  }

  return (
    <div className="space-y-2 pt-2 border-t">
      <div className="flex items-center gap-2">
        <Input
          type="number"
          min={1}
          max={10}
          value={score || ''}
          onChange={e => setScore(Number(e.target.value || 0))}
          className="w-20"
          placeholder="1-10"
        />
        <Button size="sm" variant="outline" onClick={submitScore} disabled={busy}>
          <Star className="size-3.5 mr-1" />Оценить
        </Button>
      </div>
      <div className="flex items-center gap-2">
        <Input
          type="number"
          value={award}
          onChange={e => setAward(e.target.value)}
          className="w-28"
          placeholder="₽"
        />
        <Button size="sm" onClick={announceWinner} disabled={busy}>
          <Crown className="size-3.5 mr-1" />Победитель
        </Button>
      </div>
      <div className="flex items-center gap-2">
        <Input
          value={revisionNote}
          onChange={e => setRevisionNote(e.target.value)}
          placeholder="Что нужно поправить"
          className="flex-1"
        />
        <Button size="sm" variant="outline" onClick={requestRevision} disabled={busy}>
          На доработку
        </Button>
      </div>
    </div>
  )
}

export default function SubmissionCard({ jobId, submission, attachments, isEmployer, onRefresh }: Props) {
  const subAtts = attachments.filter(a => a.submission_id === submission.id)
  return (
    <div className={`rounded-lg border p-3 space-y-2 ${submission.is_winner ? 'border-emerald-300 bg-emerald-50/50' : ''}`}>
      <div className="flex items-center justify-between gap-2">
        <p className="text-sm font-medium">
          {submission.is_final ? `Версия ${submission.version}` : `Черновик ${submission.version}`}
        </p>
        <div className="flex items-center gap-1.5">
          {submission.score != null && (
            <span className="inline-flex items-center gap-0.5 text-xs text-muted-foreground">
              <Star className="size-3" />{submission.score}/10
            </span>
          )}
          {submission.is_winner && (
            <span className="inline-flex items-center gap-0.5 text-xs text-emerald-700 font-medium">
              <Award className="size-3" />Победитель {submission.award_amount && `· ${submission.award_amount}₽`}
            </span>
          )}
        </div>
      </div>
      {submission.summary && <p className="text-sm">{submission.summary}</p>}
      {submission.time_spent_minutes != null && (
        <p className="text-xs text-muted-foreground">Затрачено: {submission.time_spent_minutes} мин</p>
      )}
      {submission.revision_note && (
        <p className="text-xs rounded bg-orange-50 border border-orange-200 px-2 py-1 text-orange-800">
          Запрос на правки: {submission.revision_note}
        </p>
      )}
      {subAtts.length > 0 && (
        <div className="space-y-1">
          {subAtts.map(a => <AttachmentRow key={a.id} a={a} />)}
        </div>
      )}
      {isEmployer && submission.is_final && !submission.is_winner && (
        <EmployerActions jobId={jobId} submission={submission} onRefresh={onRefresh} />
      )}
    </div>
  )
}
