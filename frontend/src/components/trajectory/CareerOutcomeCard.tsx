import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Badge } from '@/src/components/ui/badge'
import { Target } from 'lucide-react'
import type { CareerOutcome } from '@/src/lib/trajectoryApi'

interface Props {
  outcome: CareerOutcome
}

export default function CareerOutcomeCard({ outcome }: Props) {
  const empty =
    outcome.job_titles.length === 0 &&
    outcome.industry_paths.length === 0 &&
    !outcome.final_capabilities
  if (empty) return null
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-bold flex items-center gap-2">
          <Target className="size-4 text-emerald-500" />
          Карьерный результат
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-3 text-sm">
        {outcome.job_titles.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {outcome.job_titles.map((t) => (
              <Badge key={t} variant="outline">{t}</Badge>
            ))}
          </div>
        )}
        {outcome.final_capabilities && (
          <p className="text-muted-foreground">{outcome.final_capabilities}</p>
        )}
        {outcome.industry_paths.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {outcome.industry_paths.map((p) => (
              <Badge key={p} variant="secondary" className="text-[10px]">{p}</Badge>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
