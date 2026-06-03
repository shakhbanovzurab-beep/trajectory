import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Network } from 'lucide-react'
import { STAGE_KEYS, STAGE_LABELS, STAGE_COLORS } from './stages'

export default function StageLegend() {
  return (
    <Card>
      <CardHeader className="pb-2">
        <CardTitle className="text-sm font-bold flex items-center gap-2">
          <Network className="size-4 text-primary" />
          Этапы траектории
        </CardTitle>
      </CardHeader>
      <CardContent className="space-y-2">
        {STAGE_KEYS.map((key) => (
          <div key={key} className="flex items-center gap-2">
            <div className="size-3 rounded-full shrink-0" style={{ backgroundColor: STAGE_COLORS[key] }} />
            <span className="text-xs">{STAGE_LABELS[key]}</span>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}
