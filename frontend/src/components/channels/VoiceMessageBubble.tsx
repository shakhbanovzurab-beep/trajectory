import { useState, useEffect, useRef } from 'react'
import { Play, Pause } from 'lucide-react'
import { cn } from '@/src/lib/utils'
import { useAppStore } from '@/src/lib/store'

interface VoiceMessageBubbleProps {
  audioUrl: string
  duration: number
  waveformData: number[]
  isOwn: boolean
  transcription?: string | null
  isTranscribing?: boolean
  isTranslating?: boolean
  onTranscribe?: () => void
}

const formatTime = (seconds: number) => {
  const mins = Math.floor(seconds / 60)
  const secs = Math.floor(seconds % 60)
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

export function VoiceMessageBubble({
  audioUrl,
  duration,
  waveformData,
  isOwn,
  transcription,
  isTranscribing,
  isTranslating,
  onTranscribe,
}: VoiceMessageBubbleProps) {
  const { language } = useAppStore()
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [progress, setProgress] = useState(0)
  const [actualDuration, setActualDuration] = useState(duration)
  const audioRef = useRef<HTMLAudioElement>(null)
  const animRef = useRef<number>(0)

  useEffect(() => {
    return () => cancelAnimationFrame(animRef.current)
  }, [])

  const durationRef = useRef(Math.max(duration || 0, actualDuration || 0))

  const resolveDuration = (audio: HTMLAudioElement): number => {
    const fromAudio = isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0
    const fromSeekable = audio.seekable && audio.seekable.length > 0
      ? audio.seekable.end(audio.seekable.length - 1) : 0
    const fromProps = isFinite(duration) && duration > 0 ? duration : 0
    return Math.max(fromAudio, fromSeekable, fromProps, durationRef.current)
  }

  useEffect(() => {
    durationRef.current = Math.max(durationRef.current, actualDuration || 0, duration || 0)
  }, [actualDuration, duration])

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    let fixed = false
    const apply = () => {
      const real = resolveDuration(audio)
      if (real > 0 && real > durationRef.current) {
        durationRef.current = real
        setActualDuration(real)
      }
    }
    const onMeta = () => {
      apply()
      // WebM-blob от MediaRecorder часто отдаёт audio.duration=Infinity
      // или заниженное значение. Seek в очень дальнее время вынуждает
      // браузер пересчитать длительность через `durationchange`.
      if (!fixed && (audio.duration === Infinity || !isFinite(audio.duration))) {
        fixed = true
        const onTu = () => {
          audio.removeEventListener('timeupdate', onTu)
          apply()
          try { audio.currentTime = 0 } catch { /* noop */ }
        }
        audio.addEventListener('timeupdate', onTu)
        try { audio.currentTime = 1e101 } catch { /* noop */ }
      }
    }
    audio.addEventListener('loadedmetadata', onMeta)
    audio.addEventListener('durationchange', onMeta)
    audio.addEventListener('canplay', apply)
    return () => {
      audio.removeEventListener('loadedmetadata', onMeta)
      audio.removeEventListener('durationchange', onMeta)
      audio.removeEventListener('canplay', apply)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const trackProgress = () => {
    const audio = audioRef.current
    if (!audio) return
    const update = () => {
      if (audio.paused) return
      setCurrentTime(audio.currentTime)
      // Если за время воспроизведения нашли более длинную оценку
      // (например seekable.end вырос) — подхватываем.
      const real = resolveDuration(audio)
      if (real > durationRef.current) {
        durationRef.current = real
        setActualDuration(real)
      }
      const live = Math.max(durationRef.current, audio.currentTime)
      setProgress(live > 0 ? Math.min(1, audio.currentTime / live) : 0)
      animRef.current = requestAnimationFrame(update)
    }
    update()
  }

  const togglePlayback = () => {
    const audio = audioRef.current
    if (!audio) return
    if (isPlaying) {
      audio.pause()
      cancelAnimationFrame(animRef.current)
      setIsPlaying(false)
    } else {
      audio.play().then(() => { setIsPlaying(true); trackProgress() }).catch(() => {})
    }
  }

  const handleEnded = () => {
    setIsPlaying(false)
    setProgress(0)
    setCurrentTime(0)
    cancelAnimationFrame(animRef.current)
  }

  const bars = waveformData.length > 0 ? waveformData : new Array(40).fill(0.1)
  const isBusy = isTranscribing || isTranslating

  return (
    <div className="w-full max-w-[260px] min-w-[200px]">
      {/* Hidden audio element for mobile compatibility */}
      <audio
        ref={audioRef}
        src={audioUrl}
        preload="metadata"
        onEnded={handleEnded}
      />

      <div className="flex items-center gap-3">
        {/* Play button */}
        <button
          onClick={togglePlayback}
          className={cn(
            "w-10 h-10 rounded-full flex items-center justify-center shrink-0 transition-all active:scale-90",
            isOwn ? "bg-primary-foreground/20 text-primary-foreground" : "bg-primary/10 text-primary"
          )}
        >
          {isPlaying
            ? <Pause className="w-4 h-4" strokeWidth={2.5} fill="currentColor" />
            : <Play className="w-4 h-4 ml-0.5" strokeWidth={2.5} fill="currentColor" />
          }
        </button>

        {/* Waveform */}
        <div className="flex-1 min-w-0 flex items-center gap-[2px] h-7 overflow-hidden">
          {bars.map((amp, bi) => {
            const barProgress = bi / bars.length
            const isPlayed = barProgress <= progress
            return (
              <div
                key={`bar-${bi}`}
                className="w-[3px] rounded-full transition-colors duration-100 shrink-0"
                style={{
                  height: `${Math.max(6, amp * 28)}px`,
                  backgroundColor: isPlayed
                    ? (isOwn ? 'hsl(var(--primary-foreground))' : 'hsl(var(--primary))')
                    : (isOwn ? 'hsl(var(--primary-foreground) / 0.4)' : 'hsl(var(--muted-foreground))'),
                }}
              />
            )
          })}
        </div>

        {/* Transcribe button with spinner */}
        {onTranscribe && (
          <div className="relative shrink-0">
            {isBusy && (
              <svg className="absolute inset-[-3px] w-[calc(100%+6px)] h-[calc(100%+6px)] animate-spin" viewBox="0 0 34 34">
                <circle cx="17" cy="17" r="15" fill="none" stroke={isOwn ? 'rgba(255,255,255,0.3)' : 'hsl(var(--primary) / 0.2)'} strokeWidth="2" />
                <circle cx="17" cy="17" r="15" fill="none" stroke={isOwn ? 'rgba(255,255,255,0.8)' : 'hsl(var(--primary))'} strokeWidth="2" strokeLinecap="round" strokeDasharray="94" strokeDashoffset="70" />
              </svg>
            )}
            <button
              onClick={(e) => { e.stopPropagation(); onTranscribe() }}
              className={cn(
                "w-7 h-7 rounded-lg flex items-center justify-center transition-all active:scale-90",
                transcription
                  ? (isOwn ? "bg-primary-foreground/30 text-primary-foreground" : "bg-primary/20 text-primary")
                  : (isOwn ? "bg-primary-foreground/10 text-primary-foreground/60 hover:bg-primary-foreground/20" : "bg-primary/5 text-primary/40 hover:bg-primary/10")
              )}
              title={transcription ? (language === 'ru' ? 'Скрыть текст' : 'Hide text') : (language === 'ru' ? 'Расшифровать' : 'Transcribe')}
              disabled={isBusy}
            >
              <span className="text-[12px] font-semibold leading-none select-none">A</span>
            </button>
          </div>
        )}
      </div>

      {/* Duration */}
      <div className="flex items-center justify-between mt-1 px-1">
        <span className={cn("text-[11px] font-mono tabular-nums", isOwn ? "text-primary-foreground/40" : "text-muted-foreground")}>
          {isPlaying ? formatTime(currentTime) : formatTime(actualDuration)}
        </span>
      </div>

      {/* Transcription text */}
      {isTranscribing && (
        <div className={cn("mt-2 pt-2 border-t", isOwn ? "border-primary-foreground/10" : "border-border")}>
          <span className={cn("text-[12px] italic", isOwn ? "text-primary-foreground/50" : "text-muted-foreground")}>
            {language === 'ru' ? 'Расшифровка...' : 'Transcribing...'}
          </span>
        </div>
      )}
      {transcription && !isTranscribing && (
        <div className={cn("mt-2 pt-2 border-t", isOwn ? "border-primary-foreground/10" : "border-border")}>
          <p className={cn("text-[13px] leading-relaxed break-words", isOwn ? "text-primary-foreground/80" : "text-foreground/70")}>
            {transcription}
          </p>
        </div>
      )}
    </div>
  )
}
