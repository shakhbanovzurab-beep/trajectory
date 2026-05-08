import { Sparkles } from 'lucide-react'

interface Props {
  score: number | null | undefined
}

export default function MatchBadge({ score }: Props) {
  if (score == null) return null
  const pct = Math.round(score * 100)
  const tone =
    pct >= 75 ? 'text-emerald-600 bg-emerald-500/10' :
    pct >= 50 ? 'text-amber-600 bg-amber-500/10' :
    'text-muted-foreground bg-muted'
  return (
    <span className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${tone}`}>
      <Sparkles className="w-3 h-3" />
      Match {pct}%
    </span>
  )
}
