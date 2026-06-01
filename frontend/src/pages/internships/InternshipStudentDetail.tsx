import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { GraduationCap, Wallet } from 'lucide-react'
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
      <div className="min-h-screen bg-background">
        <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:p-8 lg:py-10 space-y-4">
          <div className="h-8 w-1/2 rounded-lg bg-muted animate-pulse" />
          <div className="h-4 w-1/3 rounded bg-muted animate-pulse" />
          <div className="h-28 rounded-2xl border border-border/70 bg-muted/30 animate-pulse" />
          <div className="h-40 rounded-2xl border border-border/70 bg-muted/30 animate-pulse" />
        </div>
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
    <div className="min-h-screen bg-background">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 lg:p-8 lg:py-10 space-y-6">
        <header className="flex items-start justify-between gap-3">
          <div className="space-y-1.5">
            <h1 className="text-2xl sm:text-3xl font-semibold tracking-tight">{student.name}</h1>
            {student.university && (
              <p className="text-sm text-muted-foreground">
                {student.university}
                {student.course != null && ` · ${courseLabel(student.course)}`}
              </p>
            )}
            {student.direction_program && (
              <p className="text-[11px] font-mono uppercase tracking-wide text-muted-foreground/70">
                {student.direction_program}
              </p>
            )}
          </div>
          <MatchBadge score={student.match_score} />
        </header>

        {(student.gpa != null || student.pay_min != null) && (
          <div className="grid gap-3 sm:grid-cols-2">
            {student.gpa != null && (
              <StatCard
                label={t('sec_gpa')}
                value={student.gpa.toFixed(2)}
                hint="из 5.00"
                icon={GraduationCap}
                tone="amber"
              />
            )}
            {student.pay_min != null && (
              <StatCard
                label={t('sec_pay_min')}
                value={`${student.pay_min.toLocaleString()} ${t('rate_per_month')}`}
                icon={Wallet}
                tone="emerald"
              />
            )}
          </div>
        )}

        <Button onClick={invite} disabled={inviteDisabled} className="rounded-xl h-11 px-6">
          {inviteLabel}
        </Button>

        {student.about_me && (
          <Section title={t('sec_about_me')}>
            <p className="text-sm leading-relaxed text-foreground/90 whitespace-pre-line">{student.about_me}</p>
          </Section>
        )}

        <ChipSection title={t('sec_target_roles')} items={labelsOf('role', student.target_roles)} />
        <ChipSection title={t('sec_specialized')} items={labelsOf('skill', student.specialized_skills)} />
        <ChipSection title={t('sec_soft_skills')} items={labelsOf('soft', student.soft_skills)} />
        <ChipSection title={t('sec_doc_sections')} items={labelsOf('doc', student.documentation_sections)} />
        <ChipSection title={t('sec_object_types')} items={labelsOf('object', student.object_types)} />
        <ChipSection title={t('sec_normative')} items={labelsOf('norm', student.normative_docs)} />
        <ChipSection title={t('sec_ai_tools')} items={labelsOf('ai', student.ai_tools)} />
        <ChipSection title={t('sec_languages')} items={student.languages} />
        <ChipSection title={t('sec_work_format')} items={labelsOf('format', student.work_format)} />
        <ToolSection title={t('sec_tool_levels')} levels={student.tool_levels} />
        <FactSection title={t('sec_practice_goal')} value={student.practice_goal} kind="practice_goal" />
        <FactSection title={t('sec_continue_after')} value={student.continue_after_practice} kind="continue_after" />
        <FactSection title={t('sec_weekly_load')} value={student.weekly_load} kind="weekly_load" />
        <FactSection title={t('sec_pay_expectation')} value={student.pay_expectation} kind="pay_expectation" />
        <FactSection title={t('sec_travel_ready')} value={student.travel_ready} kind="travel_ready" />
        <FactSection title={t('sec_own_laptop')} value={student.own_laptop} kind="own_laptop" />
      </div>
    </div>
  )
}

type Tone = 'amber' | 'violet' | 'emerald'

const TONE_BG: Record<Tone, string> = {
  amber: 'bg-amber-100 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300',
  violet: 'bg-violet-100 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300',
  emerald: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300',
}

function StatCard({
  label, value, hint, icon: Icon, tone,
}: {
  label: string; value: string; hint?: string; icon: typeof GraduationCap; tone: Tone
}) {
  return (
    <div className="rounded-2xl border border-border/70 bg-card p-5 hover:border-border transition-colors">
      <div className="flex items-center justify-between">
        <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-medium">{label}</p>
        <span className={`flex items-center justify-center size-7 rounded-lg ${TONE_BG[tone]}`}>
          <Icon className="size-3.5" />
        </span>
      </div>
      <p className="mt-2 text-2xl font-semibold tracking-tight text-foreground tabular-nums">{value}</p>
      {hint && <p className="text-[12px] text-muted-foreground mt-0.5">{hint}</p>}
    </div>
  )
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl border border-border/70 bg-card p-5 space-y-2.5 hover:border-border transition-colors">
      <p className="text-[11px] uppercase tracking-wide text-muted-foreground font-medium">{title}</p>
      <div>{children}</div>
    </section>
  )
}

function Chips({ items }: { items: string[] }) {
  return (
    <div className="flex flex-wrap gap-1.5">
      {items.map((label) => (
        <span
          key={label}
          className="text-[11px] px-2.5 py-1 rounded-full bg-muted text-foreground/80"
        >
          {label}
        </span>
      ))}
    </div>
  )
}

function ChipSection({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null
  return <Section title={title}><Chips items={items} /></Section>
}

function ToolSection({ title, levels }: { title: string; levels: Record<string, number> }) {
  const entries = Object.entries(levels)
  if (entries.length === 0) return null
  return (
    <Section title={title}>
      <ul className="space-y-1.5">
        {entries.map(([slug, level]) => (
          <li key={slug} className="flex items-center justify-between text-sm">
            <span className="text-foreground/90">{labelOf('tool', slug)}</span>
            <span className="text-muted-foreground tabular-nums">{level}/5</span>
          </li>
        ))}
      </ul>
    </Section>
  )
}

function FactSection({
  title, value, kind,
}: {
  title: string
  value: string | null
  kind:
    | 'practice_goal'
    | 'continue_after'
    | 'weekly_load'
    | 'pay_expectation'
    | 'travel_ready'
    | 'own_laptop'
}) {
  if (!value) return null
  return <Section title={title}><p className="text-sm text-foreground/90">{labelOf(kind, value)}</p></Section>
}
