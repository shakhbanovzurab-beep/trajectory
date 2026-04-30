import { useState } from 'react'
import { Button } from '@/src/components/ui/button'
import { CheckCheck, ThumbsDown, Briefcase } from 'lucide-react'
import { toast } from 'sonner'
import { outcomeApi, OutcomeEvent } from '@/src/lib/outcomeApi'

interface Props {
  vacancyId: string
  candidateId: string
}

export default function OutcomeButtons({ vacancyId, candidateId }: Props) {
  const [recorded, setRecorded] = useState<OutcomeEvent | null>(null)
  const [loading, setLoading] = useState<OutcomeEvent | null>(null)

  const record = async (event: OutcomeEvent) => {
    setLoading(event)
    try {
      await outcomeApi.record(vacancyId, candidateId, event)
      setRecorded(event)
      toast.success('Статус сохранён')
    } catch (e) {
      toast.error(`Не удалось: ${e instanceof Error ? e.message : ''}`)
    } finally {
      setLoading(null)
    }
  }

  if (recorded === 'hired') {
    return <span className="text-sm text-green-600 font-medium">✔ Нанят</span>
  }
  if (recorded === 'rejected_by_employer') {
    return <span className="text-sm text-muted-foreground">Отказан</span>
  }

  return (
    <div className="flex gap-2">
      <Button
        size="sm" variant="outline"
        disabled={loading !== null}
        onClick={() => record('interview_completed')}
      >
        <CheckCheck className="w-4 h-4 mr-1" /> Собеседование проведено
      </Button>
      <Button
        size="sm"
        disabled={loading !== null}
        onClick={() => record('hired')}
      >
        <Briefcase className="w-4 h-4 mr-1" /> Нанят
      </Button>
      <Button
        size="sm" variant="outline"
        disabled={loading !== null}
        onClick={() => record('rejected_by_employer')}
      >
        <ThumbsDown className="w-4 h-4 mr-1" /> Отказан
      </Button>
    </div>
  )
}
