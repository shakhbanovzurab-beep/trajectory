import { useState, useEffect, useRef } from 'react'
import { Play, VideoOff } from 'lucide-react'
import { useQuery } from '@tanstack/react-query'
import { cn } from '@/src/lib/utils'
import { useAppStore } from '@/src/lib/store'

interface VideoNoteBubbleProps {
  videoUrl: string
  duration: number
  thumbnail?: string | null
  isOwn: boolean
  transcription?: string | null
  isTranscribing?: boolean
  isTranslating?: boolean
  onTranscribe?: () => void
}

const formatTime = (s: number) => `${Math.floor(s / 60)}:${Math.floor(s % 60).toString().padStart(2, '0')}`
const RING_RADIUS = 116
const CIRC = 2 * Math.PI * RING_RADIUS
const SIZE = 250

export function VideoNoteBubble({
  videoUrl, duration, thumbnail, isOwn,
  transcription, isTranscribing, isTranslating, onTranscribe,
}: VideoNoteBubbleProps) {
  const { language } = useAppStore()
  const [isPlaying, setIsPlaying] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const animRef = useRef<number>(0)

  // 0-byte uploads (interrupted writes to S3) make <video> spam 416 in the
  // console. Probe with HEAD and hide the player if Content-Length is 0.
  const { data: probe } = useQuery({
    queryKey: ['videonote-probe', videoUrl],
    queryFn: async () => {
      const r = await fetch(videoUrl, { method: 'HEAD' })
      return r.ok ? r.headers.get('content-length') : null
    },
    enabled: Boolean(videoUrl),
    staleTime: Infinity,
    gcTime: 5 * 60 * 1000,
    retry: false,
  })
  const isUnavailable = probe === '0'

  const trackProgress = () => {
    const v = videoRef.current
    if (!v) return
    const update = () => {
      if (v.paused || v.ended) return
      setCurrentTime(v.currentTime)
      animRef.current = requestAnimationFrame(update)
    }
    update()
  }

  const togglePlayback = () => {
    const v = videoRef.current
    if (!v) return
    if (isPlaying) {
      v.pause(); cancelAnimationFrame(animRef.current); setIsPlaying(false)
    } else {
      v.play().then(() => { setIsPlaying(true); trackProgress() }).catch(() => {})
    }
  }

  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    const handleEnded = () => { setIsPlaying(false); setCurrentTime(0); cancelAnimationFrame(animRef.current) }
    v.addEventListener('ended', handleEnded)
    return () => { v.removeEventListener('ended', handleEnded); v.pause(); cancelAnimationFrame(animRef.current) }
  }, [videoUrl])

  const progress = duration > 0 ? currentTime / duration : 0
  const dashOffset = CIRC * (1 - progress)

  return (
    <div className="flex flex-col items-start gap-1">
      <div
        className={cn("relative group", !isUnavailable && "cursor-pointer")}
        role="button"
        tabIndex={isUnavailable ? -1 : 0}
        aria-label="Play video"
        aria-disabled={isUnavailable}
        onClick={isUnavailable ? undefined : togglePlayback}
        onKeyDown={e => !isUnavailable && e.key === 'Enter' && togglePlayback()}
      >
        <div style={{ width: SIZE, height: SIZE }} className="relative">
          <svg className="absolute inset-0 -rotate-90 w-full h-full" viewBox={`0 0 ${SIZE} ${SIZE}`}>
            <circle cx={SIZE / 2} cy={SIZE / 2} r={RING_RADIUS} fill="none" stroke={isOwn ? 'hsl(var(--primary) / 0.15)' : 'hsl(var(--muted))'} strokeWidth="3" />
            {isPlaying && (
              <circle cx={SIZE / 2} cy={SIZE / 2} r={RING_RADIUS} fill="none" stroke="hsl(var(--primary))" strokeWidth="3" strokeLinecap="round" strokeDasharray={CIRC} strokeDashoffset={dashOffset} className="transition-[stroke-dashoffset] duration-100 ease-linear" />
            )}
          </svg>

          {!isUnavailable && (
            // eslint_disable-next-line
            <video
              ref={videoRef}
              src={videoUrl}
              poster={thumbnail || undefined}
              playsInline
              {...{ 'webkit-playsinline': '' } as any}
              preload="metadata"
              className="absolute inset-[3px] rounded-full object-cover bg-gray-950"
              style={{ width: SIZE - 6, height: SIZE - 6, transform: 'scaleX(-1)' }}
            />
          )}

          {isUnavailable && (
            <div
              className="absolute inset-[3px] rounded-full bg-muted flex flex-col items-center justify-center gap-2 text-muted-foreground"
              style={{ width: SIZE - 6, height: SIZE - 6 }}
            >
              <VideoOff className="w-8 h-8" />
              <span className="text-[11px] px-4 text-center">
                {language === 'ru' ? 'Видео недоступно' : 'Video unavailable'}
              </span>
            </div>
          )}

          {!isPlaying && !isUnavailable && (
            <div className="absolute inset-[3px] rounded-full bg-black/30 flex items-center justify-center transition-opacity group-hover:bg-black/40">
              <div className="w-10 h-10 rounded-full bg-white/20 backdrop-blur-sm flex items-center justify-center">
                <Play className="w-5 h-5 text-white ml-0.5" fill="white" />
              </div>
            </div>
          )}

          {/* Duration badge */}
          <div className="absolute bottom-2 left-1/2 -translate-x-1/2 px-2 py-0.5 rounded-full bg-black/60 backdrop-blur-sm">
            <span className="text-[10px] font-mono text-white/80 tabular-nums">
              {isPlaying ? formatTime(currentTime) : formatTime(duration)}
            </span>
          </div>

          {/* Transcribe button */}
          {onTranscribe && !isUnavailable && (() => {
            const isBusy = isTranscribing || isTranslating
            return (
              <div className="absolute top-2 right-2">
                {isBusy && (
                  <svg className="absolute inset-[-4px] w-[calc(100%+8px)] h-[calc(100%+8px)] animate-spin" viewBox="0 0 36 36">
                    <circle cx="18" cy="18" r="16" fill="none" stroke="rgba(255,255,255,0.2)" strokeWidth="2" />
                    <circle cx="18" cy="18" r="16" fill="none" stroke="white" strokeWidth="2" strokeLinecap="round" strokeDasharray="100" strokeDashoffset="75" />
                  </svg>
                )}
                <div
                  role="button"
                  tabIndex={0}
                  onClick={(e) => { e.stopPropagation(); if (!isBusy) onTranscribe() }}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.stopPropagation(); if (!isBusy) onTranscribe() } }}
                  className={cn(
                    "w-7 h-7 rounded-full flex items-center justify-center cursor-pointer transition-all active:scale-90",
                    transcription ? "bg-primary text-primary-foreground" : "bg-black/50 backdrop-blur-sm text-white/70 hover:bg-black/70"
                  )}
                  title={transcription ? (language === 'ru' ? 'Скрыть' : 'Hide') : (language === 'ru' ? 'Расшифровать' : 'Transcribe')}
                >
                  <span className="text-[12px] font-semibold leading-none select-none">A</span>
                </div>
              </div>
            )
          })()}
        </div>
      </div>

      {/* Transcription */}
      {isTranscribing && (
        <div className="max-w-[250px] px-2 py-1.5 rounded-xl bg-muted/50">
          <div className="flex items-center gap-2">
            <div className="w-3 h-3 rounded-full border-2 border-primary border-t-transparent animate-spin" />
            <span className="text-[11px] italic text-muted-foreground">
              {language === 'ru' ? 'Расшифровка...' : 'Transcribing...'}
            </span>
          </div>
        </div>
      )}
      {transcription && !isTranscribing && (
        <div className="max-w-[250px] px-2 py-1.5 rounded-xl bg-muted/50">
          <p className="text-[12px] leading-relaxed text-foreground/70">{transcription}</p>
        </div>
      )}
    </div>
  )
}
