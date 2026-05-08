import { GraduationCap, Sparkles, Target, BookOpen } from 'lucide-react'
import { EducationTrajectory } from '@/src/lib/internshipsApi'

interface Props {
  trajectory: EducationTrajectory
}

interface SectionProps {
  icon: React.ReactNode
  title: string
  items: { primary: string; secondary?: string; tertiary?: string }[]
}

function Section({ icon, title, items }: SectionProps) {
  if (!items.length) return null
  return (
    <section className="space-y-2">
      <div className="flex items-center gap-2 text-sm font-semibold">
        {icon}
        {title}
      </div>
      <ul className="space-y-2">
        {items.map((item) => (
          <li key={`${item.primary}-${item.secondary ?? ''}`} className="rounded-md border p-3">
            <p className="text-sm font-medium">{item.primary}</p>
            {item.secondary && (
              <p className="text-xs text-muted-foreground mt-1">{item.secondary}</p>
            )}
            {item.tertiary && (
              <p className="text-[11px] text-muted-foreground mt-1">{item.tertiary}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

export default function TrajectoryView({ trajectory }: Props) {
  if (trajectory.status === 'failed') {
    return (
      <div className="rounded-md border border-destructive/40 bg-destructive/5 p-4 text-sm">
        Не удалось сгенерировать траекторию: {trajectory.error || 'неизвестная ошибка'}
      </div>
    )
  }
  const p = trajectory.payload
  const skills = (p.skills_to_develop || []).map((s) => ({
    primary: s.name,
    secondary: s.why,
    tertiary: s.priority ? `Приоритет: ${s.priority}` : undefined,
  }))
  const steps = (p.educational_steps || []).map((s) => ({
    primary: s.title,
    secondary: s.description,
    tertiary: s.est_hours ? `≈ ${s.est_hours} ч` : undefined,
  }))
  const gaps = (p.skill_gaps || []).map((g) => ({
    primary: g.name,
    secondary: g.severity ? `Серьёзность: ${g.severity}` : undefined,
  }))
  const directions = (p.career_directions || []).map((d) => ({
    primary: d.title,
    secondary: d.rationale,
  }))
  return (
    <div className="space-y-6">
      <Section icon={<Sparkles className="w-4 h-4" />} title="Развивать навыки" items={skills} />
      <Section icon={<BookOpen className="w-4 h-4" />} title="Образовательные шаги" items={steps} />
      <Section icon={<Target className="w-4 h-4" />} title="Пробелы в компетенциях" items={gaps} />
      <Section icon={<GraduationCap className="w-4 h-4" />} title="Карьерные направления" items={directions} />
    </div>
  )
}
