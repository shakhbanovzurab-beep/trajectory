import { useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { toast } from 'sonner'
import { Button } from '@/src/components/ui/button'
import { internshipsApi, StudentDetail } from '@/src/lib/internshipsApi'
import { labelOf, labelsOf } from '@/src/lib/internshipsLabels'
import MatchBadge from '@/src/components/internships/MatchBadge'

export default function InternshipStudentDetail() {
  const { id = '' } = useParams<{ id: string }>()
  const [student, setStudent] = useState<StudentDetail | null>(null)

  useEffect(() => {
    let alive = true
    internshipsApi
      .getStudent(id)
      .then((s) => alive && setStudent(s))
      .catch((e) => toast.error(e instanceof Error ? e.message : 'Не удалось загрузить'))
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
      toast.success('Приглашение отправлено')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка')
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

  const targetRoles = labelsOf('role', student.target_roles)
  const skills = labelsOf('skill', student.specialized_skills)
  const softSkills = labelsOf('soft', student.soft_skills)
  const docSections = labelsOf('doc', student.documentation_sections)
  const objects = labelsOf('object', student.object_types)
  const workFormats = labelsOf('format', student.work_format)

  return (
    <div className="p-6 max-w-3xl mx-auto space-y-6">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">{student.name}</h1>
          {student.university && (
            <p className="text-sm text-muted-foreground">
              {student.university}
              {student.course && ` · ${student.course} курс`}
            </p>
          )}
        </div>
        <MatchBadge score={student.match_score} />
      </div>
      <Button onClick={invite}>Пригласить на стажировку</Button>
      <section className="rounded-lg border p-4 space-y-3">
        <Field label="Целевые направления" items={targetRoles} />
        <Field label="Специализированные навыки" items={skills} />
        <Field label="Soft skills" items={softSkills} />
        <Field label="Разделы документации" items={docSections} />
        <Field label="Тип объектов" items={objects} />
        <Field label="Формат работы" items={workFormats} />
        <ToolLevels levels={student.tool_levels} />
        {student.pay_min != null && (
          <div>
            <p className="text-xs text-muted-foreground mb-1">Минимальная оплата</p>
            <p className="text-sm">{student.pay_min.toLocaleString('ru')} ₽/мес</p>
          </div>
        )}
      </section>
    </div>
  )
}

function Field({ label, items }: { label: string; items: string[] }) {
  return (
    <div>
      <p className="text-xs text-muted-foreground mb-1">{label}</p>
      {items.length === 0 ? (
        <p className="text-sm text-muted-foreground">—</p>
      ) : (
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
      )}
    </div>
  )
}

function ToolLevels({ levels }: { levels: Record<string, number> }) {
  const entries = Object.entries(levels)
  return (
    <div>
      <p className="text-xs text-muted-foreground mb-1">Инструменты</p>
      {entries.length === 0 ? (
        <p className="text-sm text-muted-foreground">—</p>
      ) : (
        <ul className="text-sm space-y-1">
          {entries.map(([slug, level]) => (
            <li key={slug} className="flex items-center justify-between">
              <span>{labelOf('tool', slug)}</span>
              <span className="text-muted-foreground">{level}/5</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
