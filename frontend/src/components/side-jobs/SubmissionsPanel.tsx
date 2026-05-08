import { useEffect, useState, useCallback } from 'react'
import { Info } from 'lucide-react'
import { sideJobApi, SideJob, SideJobAttachment, SideJobSubmission } from '@/src/lib/sideJobApi'
import SubmissionCard from './SubmissionCard'
import SubmissionDraftEditor from './SubmissionDraftEditor'

interface Props {
  job: SideJob
  isEmployer: boolean
  canSubmit: boolean
  bothSigned: boolean
}


function statusHint(job: SideJob, isEmployer: boolean, bothSigned: boolean): string {
  if (!bothSigned) {
    return isEmployer
      ? 'Сдача работ откроется после того, как обе стороны подпишут НЭП.'
      : 'Подпишите НЭП на странице задачи — после этого появится форма сдачи.'
  }
  switch (job.status) {
    case 'DRAFT':
    case 'PUBLISHED':
      return isEmployer
        ? 'Сначала переведите задачу в «Подбор» и затем «В работу» — после этого студент сможет сдавать работу.'
        : 'Дождитесь, пока работодатель запустит задачу в работу.'
    case 'MATCHING':
      return isEmployer
        ? 'Нажмите «Запустить выполнение» в правом блоке — после этого студент сможет сдавать работу.'
        : 'Работодатель должен перевести задачу в работу — потом тут появится форма сдачи.'
    case 'ACCEPTED':
    case 'PAID':
    case 'CLOSED':
    case 'RESOLVED':
      return 'Задача завершена. Ниже — итоговые работы.'
    case 'CANCELLED':
      return 'Задача отменена. Сдача работ закрыта.'
    case 'DISPUTED':
    case 'ARBITRATION':
      return 'Идёт спор — приём новых работ приостановлен до решения администратора.'
    default:
      return 'Сдача работ доступна в статусах «В работе» / «На проверке» / «На доработке».'
  }
}


function StatusBanner({ text }: { text: string }) {
  return (
    <div className="flex items-start gap-2 rounded-lg border border-blue-500/20 bg-blue-500/5 p-3 text-sm">
      <Info className="w-4 h-4 mt-0.5 text-blue-500 shrink-0" />
      <p>{text}</p>
    </div>
  )
}


export default function SubmissionsPanel({ job, isEmployer, canSubmit, bothSigned }: Props) {
  const [subs, setSubs] = useState<SideJobSubmission[]>([])
  const [atts, setAtts] = useState<SideJobAttachment[]>([])
  const [loading, setLoading] = useState(true)

  const reload = useCallback(async () => {
    const list = await sideJobApi.listSubmissions(job.id)
    setSubs(list)
    const attLists = await Promise.all(
      list.filter(s => s.is_final).map(s => sideJobApi.submissionAttachments(job.id, s.id).catch(() => [])),
    )
    setAtts(attLists.flat())
    setLoading(false)
  }, [job.id])

  useEffect(() => { reload() }, [reload])

  const finals = subs.filter(s => s.is_final).sort((a, b) => b.id - a.id)
  const drafts = subs.filter(s => !s.is_final).sort((a, b) => b.id - a.id)
  if (loading && !subs.length) {
    return (
      <div className="space-y-2 animate-pulse">
        <div className="h-20 rounded-lg border bg-muted/30" />
        <div className="h-20 rounded-lg border bg-muted/30" />
      </div>
    )
  }

  const showEditor = canSubmit && !isEmployer
  const showHint = !showEditor

  return (
    <div className="space-y-4">
      {showHint && <StatusBanner text={statusHint(job, isEmployer, bothSigned)} />}
      {showEditor && <SubmissionDraftEditor jobId={job.id} onSubmitted={reload} />}

      {!finals.length && !drafts.length && !showHint && (
        <p className="text-sm text-muted-foreground rounded-lg border border-dashed p-6 text-center">
          Работы ещё не сданы.
        </p>
      )}

      {finals.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Сданные работы</p>
          {finals.map(s => (
            <SubmissionCard
              key={s.id}
              jobId={job.id}
              submission={s}
              attachments={atts}
              isEmployer={isEmployer}
              onRefresh={reload}
            />
          ))}
        </div>
      )}

      {drafts.length > 0 && (
        <div className="space-y-2">
          <p className="text-xs uppercase tracking-wide text-muted-foreground">Черновики</p>
          {drafts.map(s => (
            <SubmissionCard
              key={s.id}
              jobId={job.id}
              submission={s}
              attachments={atts}
              isEmployer={isEmployer}
              onRefresh={reload}
            />
          ))}
        </div>
      )}
    </div>
  )
}
