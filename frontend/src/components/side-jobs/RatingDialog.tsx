import { useState } from 'react'
import { Button } from '@/src/components/ui/button'
import { toast } from 'sonner'
import { sideJobApi } from '@/src/lib/sideJobApi'

interface Props {
  jobId: string
  rateeId: string
  rateeName: string
  onDone: () => void
}

export default function RatingDialog({ jobId, rateeId, rateeName, onDone }: Props) {
  const [score, setScore] = useState(0)
  const [comment, setComment] = useState('')
  const [loading, setLoading] = useState(false)
  const [submitted, setSubmitted] = useState(false)

  if (submitted) {
    return <p className="text-sm text-green-600">✔ Оценка отправлена</p>
  }

  const submit = async () => {
    if (!score) return toast.error('Выберите оценку')
    setLoading(true)
    try {
      await sideJobApi.submitRating(jobId, { ratee_id: rateeId, score, comment: comment || undefined })
      setSubmitted(true)
      toast.success('Оценка сохранена')
      onDone()
    } catch {
      toast.error('Не удалось сохранить оценку')
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="space-y-3 p-4 border rounded-lg">
      <p className="text-sm font-medium">Оцените {rateeName}</p>
      <div className="flex gap-2">
        {[1, 2, 3, 4, 5].map(n => (
          <button type="button"
            key={n}
            onClick={() => setScore(n)}
            className={`size-8 rounded-full text-sm font-medium transition-colors ${
              score >= n ? 'bg-primary text-primary-foreground' : 'bg-muted hover:bg-muted/80'
            }`}
          >
            {n}
          </button>
        ))}
      </div>
      <textarea aria-label="Комментарий (необязательно)"
        value={comment}
        onChange={e => setComment(e.target.value)}
        placeholder="Комментарий (необязательно)"
        rows={3}
        maxLength={1000}
        className="w-full p-2 rounded border border-input bg-background text-sm"
      />
      <Button size="sm" onClick={submit} disabled={loading || !score}>
        Отправить оценку
      </Button>
    </div>
  )
}
