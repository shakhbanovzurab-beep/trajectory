import { useState } from 'react'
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

interface Props {
  variant?: 'inline' | 'bar'
}

/** UI for the global player. Audio element lives in <AudioEngine />.
 *  - 'inline': компактный pill, ставится в navbar между поиском и темой (desktop).
 *  - 'bar':    полноширинная полоса под header (mobile).
 */
export default function GlobalAudioPlayer({ variant = 'inline' }: Props) {
  const {
    track, isPlaying, currentTime, duration, playbackRate,
    togglePlay, setRate, stop, requestSeek,
  } = useAudioPlayer()
  const [muted, setMuted] = useState(false)

  if (!track) return null

  const live = Math.max(duration, currentTime, 1)
  const pct = Math.min(100, (currentTime / live) * 100)

  const onSeekBar = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    requestSeek(ratio * live)
  }

  const cycleRate = () => {
    const idx = RATES.indexOf(playbackRate)
    setRate(RATES[(idx + 1) % RATES.length])
  }

  const wrapper = variant === 'bar'
    ? 'lg:hidden flex w-full items-center gap-2 h-12 px-3 bg-card border-b border-border/60 sticky top-14 z-30'
    : 'hidden lg:flex flex-1 min-w-0 max-w-md mx-2 items-center gap-2 h-10 px-3 rounded-xl bg-muted/40 border border-border/60'

  return (
    <div className={wrapper}>
      <button
        type="button"
        onClick={togglePlay}
        aria-label={isPlaying ? 'Пауза' : 'Воспроизвести'}
        className="size-7 rounded-full bg-primary text-primary-foreground flex items-center justify-center shrink-0 hover:bg-primary/90 transition-colors"
      >
        {isPlaying
          ? <Pause className="size-3" fill="currentColor" />
          : <Play className="size-3 ml-0.5" fill="currentColor" />}
      </button>

      <div className="flex-1 min-w-0">
        <div className="flex items-center justify-between gap-1">
          <p className={cn(
            'font-medium text-foreground truncate',
            variant === 'bar' ? 'text-[13px]' : 'text-[11px] hidden sm:block',
          )}>
            {track.title}
          </p>
          <span className={cn(
            'text-muted-foreground tabular-nums shrink-0 ml-auto',
            variant === 'bar' ? 'text-[11px]' : 'text-[10px]',
          )}>
            {formatTime(currentTime)} / {formatTime(duration)}
          </span>
        </div>
        <div
          role="slider"
          aria-label="Перемотка"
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
        className={cn(
          'shrink-0 h-7 px-1.5 rounded-md items-center justify-center text-[10px] font-medium leading-none text-muted-foreground hover:text-foreground hover:bg-muted transition-colors tabular-nums',
          variant === 'bar' ? 'inline-flex' : 'hidden sm:inline-flex',
        )}
      >
        {playbackRate}x
      </button>
      <button
        type="button"
        onClick={() => setMuted((v) => !v)}
        aria-label={muted ? 'Включить звук' : 'Выключить звук'}
        className={cn(
          'shrink-0 size-7 rounded-md items-center justify-center transition-colors',
          variant === 'bar' ? 'flex' : 'hidden sm:flex',
          muted
            ? 'text-rose-600 hover:bg-rose-50 dark:text-amber-400 dark:hover:bg-amber-500/15'
            : 'text-muted-foreground hover:text-foreground hover:bg-muted',
        )}
      >
        {muted ? <VolumeX className="size-3.5" /> : <Volume2 className="size-3.5" />}
      </button>
      <button
        type="button"
        onClick={stop}
        aria-label="Закрыть плеер"
        className="shrink-0 size-7 rounded-md flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-muted transition-colors"
      >
        <X className="size-3.5" />
      </button>
    </div>
  )
}
