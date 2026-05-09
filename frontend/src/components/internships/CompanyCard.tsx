import { Link } from 'react-router-dom'
import { Building2, Star, Users, CheckCircle2 } from 'lucide-react'
import { CompanyCard as Card } from '@/src/lib/internshipsApi'
import { labelOf } from '@/src/lib/internshipsLabels'
import { useTr } from '@/src/lib/internshipsT'
import MatchBadge from './MatchBadge'

interface Props {
  card: Card
}

export default function CompanyCardItem({ card }: Props) {
  const t = useTr()
  return (
    <Link
      to={`/internships/companies/${card.user_id}`}
      className="block rounded-lg border bg-card p-4 hover:bg-muted/30 transition"
    >
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <p className="text-sm font-semibold truncate flex items-center gap-2">
            <Building2 className="w-4 h-4 shrink-0 text-muted-foreground" />
            {card.name}
          </p>
          {card.legal_name && (
            <p className="text-xs text-muted-foreground truncate">{card.legal_name}</p>
          )}
        </div>
        <MatchBadge score={card.match_score} />
      </div>
      {card.application_status === 'pending' && (
        <div className="mt-2 inline-flex items-center gap-1 text-xs text-emerald-600">
          <CheckCircle2 className="w-3.5 h-3.5" />
          {t('btn_applied')}
        </div>
      )}
      {card.application_status === 'accepted' && (
        <div className="mt-2 inline-flex items-center gap-1 text-xs text-emerald-600">
          <CheckCircle2 className="w-3.5 h-3.5" />
          {t('btn_apply_accepted')}
        </div>
      )}
      <div className="mt-3 flex flex-wrap gap-3 text-xs text-muted-foreground">
        {card.industry && <span>{labelOf('company_type', card.industry)}</span>}
        {card.company_size && (
          <span className="inline-flex items-center gap-1">
            <Users className="w-3 h-3" />
            {labelOf('company_size', card.company_size)}
          </span>
        )}
        {card.avg_rating != null && (
          <span className="inline-flex items-center gap-1">
            <Star className="w-3 h-3 fill-amber-400 text-amber-400" />
            {card.avg_rating.toFixed(1)} ({card.review_count})
          </span>
        )}
      </div>
      {card.description && (
        <p className="mt-2 text-xs text-muted-foreground line-clamp-2">{card.description}</p>
      )}
    </Link>
  )
}
