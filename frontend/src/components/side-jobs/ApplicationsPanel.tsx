import { useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Check, X } from 'lucide-react'
import { Button } from '@/src/components/ui/button'
import { Textarea } from '@/src/components/ui/textarea'
import { sideJobApi, SideJob, SideJobApplication } from '@/src/lib/sideJobApi'
import { toast } from 'sonner'

interface EmployerProps {
  job: SideJob
  isEmployer: true
}

interface StudentProps {
  job: SideJob
  isEmployer: false
}

type Props = EmployerProps | StudentProps

const STATUS_LABEL: Record<SideJobApplication['status'], string> = {
  pending: 'Ожидает', accepted: 'Принята', rejected: 'Отклонена', withdrawn: 'Отозвана',
}

function ApplicationRow({ app, jobId, onRefresh }: { app: SideJobApplication; jobId: string; onRefresh: () => void }) {
  const review = async (action: 'accept' | 'reject') => {
    try {
      await sideJobApi.reviewApplication(jobId, app.id, action)
      onRefresh()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Ошибка') }
  }
  return (
    <div className="rounded-lg border p-3 space-y-2">
      <div className="flex items-start justify-between gap-2">
        <div className="text-sm">
          <p className="font-medium">Студент {app.student_id.slice(0, 8)}…</p>
          <p className="text-xs text-muted-foreground">
            Подал {new Date(app.applied_at).toLocaleString('ru')} · {STATUS_LABEL[app.status]}
          </p>
        </div>
        {app.status === 'pending' && (
          <div className="flex items-center gap-1">
            <Button size="sm" variant="outline" onClick={() => review('accept')}>
              <Check className="size-3.5 mr-1" />Принять
            </Button>
            <Button size="sm" variant="ghost" onClick={() => review('reject')}>
              <X className="size-3.5" />
            </Button>
          </div>
        )}
      </div>
      {app.cover_note && <p className="text-sm text-muted-foreground">{app.cover_note}</p>}
    </div>
  )
}

function StudentApplyForm({ jobId, onApplied }: { jobId: string; onApplied: () => void }) {
  const [note, setNote] = useState('')
  const [busy, setBusy] = useState(false)
  const apply = async () => {
    setBusy(true)
    try {
      await sideJobApi.apply(jobId, note || null)
      toast.success('Заявка подана')
      onApplied()
    } catch (e) { toast.error(e instanceof Error ? e.message : 'Ошибка') }
    finally { setBusy(false) }
  }
  return (
    <div className="rounded-lg border p-4 space-y-2">
      <p className="text-sm font-medium">Откликнуться</p>
      <Textarea
        value={note}
        onChange={e => setNote(e.target.value)}
        rows={3}
        placeholder="Кратко: почему именно вы подходите (опционально)"
      />
      <Button size="sm" onClick={apply} disabled={busy}>
        {busy ? 'Отправка…' : 'Откликнуться'}
      </Button>
    </div>
  )
}

export default function ApplicationsPanel(props: Props) {
  const { job, isEmployer } = props
  const { data, isLoading: loading, refetch } = useQuery({
    queryKey: ['side-job-applications', job.id, isEmployer],
    queryFn: async () => {
      if (isEmployer) {
        return { list: await sideJobApi.listApplications(job.id).catch(() => [] as SideJobApplication[]), mine: null as SideJobApplication | null }
      }
      return { list: [] as SideJobApplication[], mine: await sideJobApi.myApplication(job.id).catch(() => null) }
    },
  })
  const list = data?.list ?? []
  const mine = data?.mine ?? null
  const reload = () => { refetch() }

  if (loading && !list.length && !mine) {
    return (
      <div className="space-y-2 animate-pulse">
        <div className="h-16 rounded-lg border bg-muted/30" />
      </div>
    )
  }

  if (!isEmployer) {
    if (mine) {
      return (
        <div className="rounded-lg border p-3 text-sm space-y-1">
          <p className="font-medium">Ваша заявка</p>
          <p className="text-muted-foreground">Статус: {STATUS_LABEL[mine.status]}</p>
          {mine.cover_note && <p>{mine.cover_note}</p>}
        </div>
      )
    }
    if (job.mode === 'named') return null
    if (!['PUBLISHED', 'MATCHING'].includes(job.status)) {
      return <p className="text-sm text-muted-foreground">Приём откликов закрыт.</p>
    }
    return <StudentApplyForm jobId={job.id} onApplied={reload} />
  }

  if (!list.length) return <p className="text-sm text-muted-foreground">Заявок ещё нет.</p>
  return (
    <div className="space-y-2">
      {list.map(a => <ApplicationRow key={a.id} app={a} jobId={job.id} onRefresh={reload} />)}
    </div>
  )
}
