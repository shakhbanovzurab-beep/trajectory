import { useEffect, useState, useCallback } from 'react'
import { sideJobApi, SideJob, SideJobAttachment, SideJobSubmission } from '@/src/lib/sideJobApi'
import SubmissionCard from './SubmissionCard'
import SubmissionDraftEditor from './SubmissionDraftEditor'

interface Props {
  job: SideJob
  isEmployer: boolean
  canSubmit: boolean
}

export default function SubmissionsPanel({ job, isEmployer, canSubmit }: Props) {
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

  if (loading) return <p className="text-sm text-muted-foreground">Загрузка работ…</p>

  const finals = subs.filter(s => s.is_final).sort((a, b) => b.id - a.id)
  const drafts = subs.filter(s => !s.is_final).sort((a, b) => b.id - a.id)

  return (
    <div className="space-y-4">
      {canSubmit && !isEmployer && (
        <SubmissionDraftEditor jobId={job.id} onSubmitted={reload} />
      )}

      {!finals.length && !drafts.length && (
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
