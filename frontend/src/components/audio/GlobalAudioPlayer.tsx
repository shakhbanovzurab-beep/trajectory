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

    // Точная длительность через Web Audio API — единственный надёжный способ
    // для WebM-blob, где audio.duration часто врёт или = Infinity.
    let cancelled = false
    ;(async () => {
      try {
        const res = await fetch(track.src)
        const buffer = await res.arrayBuffer()
        const Ctx: typeof AudioContext = (window as unknown as { AudioContext: typeof AudioContext; webkitAudioContext?: typeof AudioContext })
          .AudioContext
          ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
          ?? null as unknown as typeof AudioContext
        if (!Ctx) return
        const ctx = new Ctx()
        const decoded = await ctx.decodeAudioData(buffer.slice(0))
        if (!cancelled && decoded.duration > 0) {
          setDuration(decoded.duration)
        }
        try { await ctx.close() } catch { /* noop */ }
      } catch { /* fallback на event-based duration */ }
    })()

    return () => { cancelled = true }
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
    <div className="flex flex-1 min-w-0 max-w-md mx-2 items-center gap-2 h-10 px-3 rounded-xl bg-muted/40 border border-border/60">
      <audio
        ref={audioRef}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const audio = e.currentTarget
          const real = resolveDuration(audio, track?.duration ?? 0)
          if (real > 0) setDuration(real)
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

      <button
        type="button"
        onClick={togglePlay}
        aria-label={isPlaying ? 'Пауза' : 'Воспроизвести'}
        className="w-7 h-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center shrink-0 hover:bg-primary/90 transition-colors"
      >
        {isPlaying
          ? <Pause className="w-3 h-3" fill="currentColor" />
          : <Play className="w-3 h-3 ml-0.5" fill="currentColor" />}
      </button>

      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-2">
          <p className="text-[11px] font-medium text-foreground truncate">{track.title}</p>
          <span className="text-[10px] text-muted-foreground tabular-nums shrink-0">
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
          className="mt-0.5 h-1 rounded-full bg-muted cursor-pointer overflow-hidden"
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
        className="shrink-0 h-7 px-1.5 rounded-md text-[10px] font-medium text-muted-foreground hover:text-foreground hover:bg-muted transition-colors tabular-nums"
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
          'shrink-0 w-7 h-7 rounded-md flex items-center justify-center transition-colors',
          muted ? 'text-rose-600 hover:bg-rose-50 dark:text-amber-400 dark:hover:bg-amber-500/15' : 'text-muted-foreground hover:text-foreground hover:bg-muted',
        )}
      >
        {muted ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
      </button>
      <button
        type="button"
        onClick={stop}
        aria-label="Закрыть плеер"
        className="shrink-0 w-7 h-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
      >
        <X className="w-3.5 h-3.5" />
      </button>
    </div>
  )
}
