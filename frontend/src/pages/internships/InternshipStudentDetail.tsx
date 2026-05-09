import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/src/components/ui/button'
import { internshipsApi, StudentDetail } from '@/src/lib/internshipsApi'
import { courseLabel, labelOf, labelsOf } from '@/src/lib/internshipsLabels'
import { useTr } from '@/src/lib/internshipsT'
import MatchBadge from '@/src/components/internships/MatchBadge'

export default function InternshipStudentDetailPage() {
  const t = useTr()
  const { id = '' } = useParams<{ id: string }>()
  const [student, setStudent] = useState<StudentDetail | null>(null)

  useEffect(() => {
    let alive = true
    internshipsApi
      .getStudent(id)
      .then((s) => alive && setStudent(s))
      .catch((e) => toast.error(e instanceof Error ? e.message : 'Error'))
    return () => {
      alive = false
    }
  }, [id])

  async function invite() {
    if (!student) return
    try {
      await internshipsApi.submitApplication({
        counterparty_id: student.user_id,
        direction: 'company_invite',
      })
      toast.success(t('btn_invited'))
      setStudent({ ...student, invitation_status: 'pending' })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error')
    }
  }

  if (!student) {
    return (
      <div className="p-6 max-w-3xl mx-auto space-y-4">
        <div className="h-8 w-1/2 rounded bg-muted animate-pulse" />
        <div className="h-4 w-1/3 rounded bg-muted animate-pulse" />
        <div className="h-40 rounded-lg border bg-muted/30 animate-pulse" />
      </div>
    )
  }

  const inviteStatus = student.invitation_status
  const inviteLabel =
    inviteStatus === 'pending'
      ? t('btn_invited')
      : inviteStatus === 'accepted'
      ? t('btn_invite_accepted')
      : inviteStatus === 'rejected' ||
        inviteStatus === 'withdrawn' ||
        inviteStatus === 'auto_rejected'
      ? t('btn_invite_rejected')
      : t('btn_invite')
  const inviteDisabled = inviteStatus === 'pending' || inviteStatus === 'accepted'

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
      <header className="flex items-start justify-between gap-3">
        <div className="space-y-1">
          <h1 className="text-2xl font-bold">{student.name}</h1>
          {student.university && (
            <p className="text-sm text-muted-foreground">
              {student.university}
              {student.course != null && ` · ${courseLabel(student.course)}`}
            </p>
          )}
          {student.direction_program && (
            <p className="text-xs text-muted-foreground">
              {student.direction_program}
            </p>
          )}
        </div>
        <MatchBadge score={student.match_score} />
      </header>

      {(student.gpa != null || student.pay_min != null) && (
        <div className="grid grid-cols-2 gap-3">
          {student.gpa != null && (
            <Stat label={t('sec_gpa')} value={student.gpa.toFixed(2)} />
          )}
          {student.pay_min != null && (
            <Stat
              label={t('sec_pay_min')}
              value={`${student.pay_min.toLocaleString()} ${t('rate_per_month')}`}
            />
          )}
        </div>
      )}

      <Button onClick={invite} disabled={inviteDisabled}>
        {inviteLabel}
      </Button>

      {student.about_me && (
        <Section title={t('sec_about_me')}>
          <p className="text-sm whitespace-pre-line">{student.about_me}</p>
        </Section>
      )}

      <Section title={t('sec_target_roles')}>
        <Chips items={labelsOf('role', student.target_roles)} />
      </Section>
      <Section title={t('sec_specialized')}>
        <Chips items={labelsOf('skill', student.specialized_skills)} />
      </Section>
      <Section title={t('sec_soft_skills')}>
        <Chips items={labelsOf('soft', student.soft_skills)} />
      </Section>
      <Section title={t('sec_doc_sections')}>
        <Chips items={labelsOf('doc', student.documentation_sections)} />
      </Section>
      <Section title={t('sec_object_types')}>
        <Chips items={labelsOf('object', student.object_types)} />
      </Section>
      <Section title={t('sec_normative')}>
        <Chips items={labelsOf('norm', student.normative_docs)} />
      </Section>
      <Section title={t('sec_ai_tools')}>
        <Chips items={labelsOf('ai', student.ai_tools)} />
      </Section>
      <Section title={t('sec_languages')}>
        <Chips items={student.languages} />
      </Section>
      <Section title={t('sec_work_format')}>
        <Chips items={labelsOf('format', student.work_format)} />
      </Section>
      <Section title={t('sec_tool_levels')}>
        <ToolLevels levels={student.tool_levels} />
      </Section>
      <Section title={t('sec_practice_goal')}>
        <Single value={student.practice_goal} kind="practice_goal" />
      </Section>
      <Section title={t('sec_continue_after')}>
        <Single value={student.continue_after_practice} kind="continue_after" />
      </Section>
      <Section title={t('sec_weekly_load')}>
        <Single value={student.weekly_load} kind="weekly_load" />
      </Section>
      <Section title={t('sec_pay_expectation')}>
        <Single value={student.pay_expectation} kind="pay_expectation" />
      </Section>
      <Section title={t('sec_travel_ready')}>
        <Single value={student.travel_ready} kind="travel_ready" />
      </Section>
      <Section title={t('sec_own_laptop')}>
        <Single value={student.own_laptop} kind="own_laptop" />
      </Section>
    </div>
  )
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border bg-card px-4 py-3">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{label}</p>
      <p className="text-lg font-semibold mt-0.5">{value}</p>
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-lg border p-4 space-y-2">
      <p className="text-xs uppercase tracking-wide text-muted-foreground">{title}</p>
      <div>{children}</div>
    </section>
  )
}

function Chips({ items }: { items: string[] }) {
  if (items.length === 0) return <Empty />
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((label) => (
        <span
          key={label}
          className="text-xs px-2 py-0.5 rounded-full bg-muted text-foreground/80"
        >
          {label}
        </span>
      ))}
    </div>
  )
}

function ToolLevels({ levels }: { levels: Record<string, number> }) {
  const entries = Object.entries(levels)
  if (entries.length === 0) return <Empty />
  return (
    <ul className="text-sm space-y-1">
      {entries.map(([slug, level]) => (
        <li key={slug} className="flex items-center justify-between">
          <span>{labelOf('tool', slug)}</span>
          <span className="text-muted-foreground">{level}/5</span>
        </li>
      ))}
    </ul>
  )
}

function Single({
  value,
  kind,
}: {
  value: string | null
  kind:
    | 'practice_goal'
    | 'continue_after'
    | 'weekly_load'
    | 'pay_expectation'
    | 'travel_ready'
    | 'own_laptop'
}) {
  if (!value) return <Empty />
  return <p className="text-sm">{labelOf(kind, value)}</p>
}

function Empty() {
  const t = useTr()
  return <p className="text-sm text-muted-foreground">{t('emdash')}</p>
}
