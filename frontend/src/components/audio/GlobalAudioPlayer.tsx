import { useEffect, useRef, useState } from 'react'
import { Pause, Play, Volume2, VolumeX, X } from 'lucide-react'
import { useAudioPlayer } from '@/src/lib/audioPlayerStore'
import { cn } from '@/src/lib/utils'

const RATES = [1, 1.25, 1.5, 2]

function formatTime(s: number): string {
  if (!isFinite(s) || s < 0) return '0:00'
  const m = Math.floor(s / 60)
  const sec = Math.floor(s % 60)
  return `${m}:${sec.toString().padStart(2, '0')}`
}

export default function GlobalAudioPlayer() {
  const {
    track, isPlaying, currentTime, duration, playbackRate, seekTo,
    setIsPlaying, setCurrentTime, setDuration, togglePlay, setRate, stop, consumeSeek,
  } = useAudioPlayer()

  const audioRef = useRef<HTMLAudioElement>(null)
  const fixedRef = useRef(false)
  const [muted, setMuted] = useState(false)

  const resolveDuration = (audio: HTMLAudioElement, fallback: number): number => {
    const fromAudio = isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0
    const fromSeekable = audio.seekable && audio.seekable.length > 0
      ? audio.seekable.end(audio.seekable.length - 1) : 0
    return Math.max(fromAudio, fromSeekable, fallback, audio.currentTime)
  }

  useEffect(() => {
    const audio = audioRef.current
    if (!audio || !track) return
    fixedRef.current = false
    audio.src = track.src
    audio.load()
  }, [track?.id])

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    audio.playbackRate = playbackRate
  }, [playbackRate])

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    if (isPlaying) audio.play().catch(() => setIsPlaying(false))
    else audio.pause()
  }, [isPlaying, track?.id])

  useEffect(() => {
    if (seekTo == null) return
    const audio = audioRef.current
    if (audio) {
      try { audio.currentTime = seekTo } catch { /* noop */ }
    }
    consumeSeek()
  }, [seekTo])

  if (!track) return null

  const pct = duration > 0 ? Math.min(100, (currentTime / duration) * 100) : 0

  const onSeekBar = (e: React.MouseEvent<HTMLDivElement>) => {
    const audio = audioRef.current
    const live = isFinite(audio?.duration ?? NaN) && (audio?.duration ?? 0) > 0
      ? (audio!.duration) : duration
    if (!live) return
    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    if (audio) audio.currentTime = ratio * live
  }

  const cycleRate = () => {
    const idx = RATES.indexOf(playbackRate)
    setRate(RATES[(idx + 1) % RATES.length])
  }

  return (
    <div className="fixed top-0 left-0 right-0 z-[60] flex justify-center pointer-events-none">
      <div className="pointer-events-auto m-2 sm:m-3 w-full max-w-3xl rounded-2xl border border-border/70 bg-card/95 backdrop-blur shadow-lg">
        <audio
          ref={audioRef}
          preload="metadata"
          onLoadedMetadata={(e) => {
            const audio = e.currentTarget
            const real = resolveDuration(audio, track?.duration ?? 0)
            if (real > 0) setDuration(real)
            // WebM-blob от MediaRecorder часто даёт duration=Infinity или
            // заниженное значение. Хак: seek в очень дальнее время
            // вынуждает браузер пересчитать длительность.
            if (!fixedRef.current && (audio.duration === Infinity || !isFinite(audio.duration))) {
              fixedRef.current = true
              const onTu = () => {
                audio.removeEventListener('timeupdate', onTu)
                const fixed = resolveDuration(audio, track?.duration ?? 0)
                if (fixed > 0) setDuration(fixed)
                try { audio.currentTime = 0 } catch { /* noop */ }
              }
              audio.addEventListener('timeupdate', onTu)
              try { audio.currentTime = 1e101 } catch { /* noop */ }
            }
          }}
          onDurationChange={(e) => {
            const real = resolveDuration(e.currentTarget, track?.duration ?? 0)
            if (real > 0) setDuration(real)
          }}
          onTimeUpdate={(e) => {
            setCurrentTime(e.currentTarget.currentTime)
            const real = resolveDuration(e.currentTarget, track?.duration ?? 0)
            if (real > 0) setDuration(real)
          }}
          onEnded={() => { setIsPlaying(false); setCurrentTime(0) }}
        />
        <div className="px-3 sm:px-4 py-2.5 flex items-center gap-2.5 sm:gap-3">
          <button
            type="button"
            onClick={togglePlay}
            aria-label={isPlaying ? 'Пауза' : 'Воспроизвести'}
            className="w-9 h-9 rounded-full bg-primary text-primary-foreground flex items-center justify-center shrink-0 hover:bg-primary/90 transition-colors"
          >
            {isPlaying
              ? <Pause className="w-4 h-4" fill="currentColor" />
              : <Play className="w-4 h-4 ml-0.5" fill="currentColor" />}
          </button>

          <div className="flex-1 min-w-0">
            <div className="flex items-center justify-between gap-2">
              <p className="text-[13px] font-medium text-foreground truncate">{track.title}</p>
              <span className="text-[11px] text-muted-foreground tabular-nums shrink-0">
                {formatTime(currentTime)} / {formatTime(duration)}
              </span>
            </div>
            <div
              role="slider"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
              tabIndex={0}
              onClick={onSeekBar}
              className="mt-1.5 h-1.5 rounded-full bg-muted cursor-pointer overflow-hidden"
            >
              <div
                className="h-full bg-primary transition-[width] duration-100"
                style={{ width: `${pct}%` }}
              />
            </div>
          </div>

          <button
            type="button"
            onClick={cycleRate}
            className="hidden sm:inline-flex shrink-0 h-8 px-2 rounded-lg text-[12px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            {playbackRate}x
          </button>
          <button
            type="button"
            onClick={() => {
              const audio = audioRef.current
              if (audio) audio.muted = !audio.muted
              setMuted((v) => !v)
            }}
            aria-label={muted ? 'Включить звук' : 'Выключить звук'}
            className={cn(
              'shrink-0 w-8 h-8 rounded-lg flex items-center justify-center transition-colors',
              muted ? 'text-rose-600 hover:bg-rose-50 dark:text-amber-400 dark:hover:bg-amber-500/15' : 'text-muted-foreground hover:text-foreground hover:bg-muted',
            )}
          >
            {muted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
          </button>
          <button
            type="button"
            onClick={stop}
            aria-label="Закрыть плеер"
            className="shrink-0 w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  )
}
