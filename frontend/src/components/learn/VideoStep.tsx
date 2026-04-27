import { useEffect, useRef, useState } from 'react'
import { Button } from '@/src/components/ui/button'
import type { LearnStep } from '@/src/lib/learnApi'

interface Props {
  step: LearnStep
  onComplete: () => void
  completing: boolean
}

export default function VideoStep({ step, onComplete, completing }: Props) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [watchedPercent, setWatchedPercent] = useState(0)
  const alreadyDone = step.progress?.state === 'completed'
  const url = typeof step.content.url === 'string' ? step.content.url : ''
  const poster = typeof step.content.poster === 'string' ? step.content.poster : undefined

  useEffect(() => {
    const video = videoRef.current
    if (!video) return
    const onTime = () => {
      if (!video.duration) return
      const pct = Math.round((video.currentTime / video.duration) * 100)
      setWatchedPercent((prev) => (pct > prev ? pct : prev))
    }
    video.addEventListener('timeupdate', onTime)
    return () => video.removeEventListener('timeupdate', onTime)
  }, [step.id])

  const canComplete = alreadyDone || watchedPercent >= 85

  return (
    <div className="space-y-4">
      {url ? (
        <video
          ref={videoRef}
          src={url}
          poster={poster}
          controls
          className="w-full rounded-md bg-zinc-950"
        />
      ) : (
        <div className="rounded-md border p-6 text-sm text-muted-foreground">
          Видео для этого шага ещё не загружено автором.
        </div>
      )}
      <div className="flex items-center justify-between">
        <p className="text-xs text-muted-foreground">
          Прогресс просмотра: {watchedPercent}% {canComplete ? '' : '(≥85% чтобы завершить)'}
        </p>
        <Button onClick={onComplete} disabled={completing || !canComplete}>
          {alreadyDone ? 'Просмотрено' : completing ? 'Сохраняем…' : 'Завершить шаг'}
        </Button>
      </div>
    </div>
  )
}
