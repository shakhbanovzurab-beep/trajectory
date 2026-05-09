import { Link } from 'react-router-dom'
import { CheckCircle2, GraduationCap } from 'lucide-react'
import { StudentCard as Card } from '@/src/lib/internshipsApi'
import { courseLabel, labelsOf } from '@/src/lib/internshipsLabels'
import { useTr } from '@/src/lib/internshipsT'
import MatchBadge from './MatchBadge'

interface Props {
  card: Card
  to?: string
}

export default function StudentCardItem({ card, to }: Props) {
  const t = useTr()
  const link = to || `/employer/internships/students/${card.user_id}`
  return (
    <Link
      to={link}
      className="block rounded-lg border bg-card p-4 hover:bg-muted/30 transition"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <p className="text-sm font-semibold truncate">{card.name}</p>
          {card.university && (
            <p className="text-xs text-muted-foreground truncate inline-flex items-center gap-1">
              <GraduationCap className="w-3 h-3" />
              {card.university}
              {card.course != null && ` · ${courseLabel(card.course)}`}
            </p>
          )}
        </div>
        <MatchBadge score={card.match_score} />
      </div>
      {card.invitation_status === 'pending' && (
        <div className="mt-2 inline-flex items-center gap-1 text-xs text-emerald-600">
          <CheckCircle2 className="w-3.5 h-3.5" />
          {t('btn_invited')}
        </div>
      )}
      {card.invitation_status === 'accepted' && (
        <div className="mt-2 inline-flex items-center gap-1 text-xs text-emerald-600">
          <CheckCircle2 className="w-3.5 h-3.5" />
          {t('btn_invite_accepted')}
        </div>
      )}
      {card.gpa != null && (
        <p className="mt-1 text-xs text-muted-foreground">
          {t('sec_gpa')}: <span className="font-medium text-foreground">{card.gpa.toFixed(2)}</span>
        </p>
      )}
      {card.target_roles.length > 0 && (
        <div className="mt-3 flex flex-wrap gap-1">
          {labelsOf('role', card.target_roles.slice(0, 4)).map((label) => (
            <span
              key={label}
              className="inline-block text-[11px] px-2 py-0.5 rounded-full bg-muted text-foreground/80"
            >
              {label}
            </span>
          ))}
        </div>
      )}
      {card.specialized_skills.length > 0 && (
        <p className="mt-2 text-xs text-muted-foreground line-clamp-1">
          {t('sec_specialized')}: {labelsOf('skill', card.specialized_skills.slice(0, 5)).join(', ')}
        </p>
      )}
    </Link>
  )
}
