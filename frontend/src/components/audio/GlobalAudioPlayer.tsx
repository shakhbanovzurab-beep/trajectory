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
 *  - 'inline': компактный pill в navbar (desktop).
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

  const isBar = variant === 'bar'

  return (
    <div
      className={cn(
        'group/player items-center transition-all duration-300 ease-out',
        isBar
          ? 'lg:hidden flex w-full h-12 px-3 gap-3 bg-background/70 backdrop-blur-xl backdrop-saturate-150 border-b border-border/40 sticky top-14 z-30'
          : [
              'hidden lg:flex flex-1 min-w-0 max-w-md mx-2 h-10 pl-1 pr-1.5 gap-2.5',
              'rounded-full bg-background/55 backdrop-blur-xl backdrop-saturate-150',
              'ring-1 ring-border/50 hover:ring-border/80',
              'shadow-[0_1px_2px_rgba(0,0,0,0.04),0_10px_24px_-14px_rgba(0,0,0,0.18)]',
              'dark:shadow-[0_1px_2px_rgba(0,0,0,0.4),0_10px_24px_-12px_rgba(0,0,0,0.6)]',
            ],
      )}
    >
      <button
        type="button"
        onClick={togglePlay}
        aria-label={isPlaying ? 'Пауза' : 'Воспроизвести'}
        className={cn(
          'rounded-full bg-foreground text-background flex items-center justify-center shrink-0',
          'shadow-[0_2px_8px_-2px_rgba(0,0,0,0.3),inset_0_-1px_0_rgba(0,0,0,0.1)]',
          'dark:shadow-[0_2px_8px_-2px_rgba(255,255,255,0.18),inset_0_1px_0_rgba(255,255,255,0.15)]',
          'transition-transform duration-200 ease-out',
          'hover:scale-[1.06] active:scale-[0.94]',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          isBar ? 'size-9' : 'size-8',
        )}
      >
        {isPlaying
          ? <Pause className={cn(isBar ? 'size-3.5' : 'size-3')} fill="currentColor" />
          : <Play className={cn('ml-[1.5px]', isBar ? 'size-3.5' : 'size-3')} fill="currentColor" />}
      </button>

      <div className="flex-1 min-w-0 flex flex-col gap-[5px]">
        <div className="flex items-center justify-between gap-2 leading-none">
          <p className={cn(
            'font-medium text-foreground/85 truncate tracking-tight',
            isBar ? 'text-[13px]' : 'text-[11.5px] hidden sm:block',
          )}>
            {track.title}
          </p>
          <span className={cn(
            'tabular-nums shrink-0 ml-auto font-medium leading-none',
            isBar ? 'text-[11px]' : 'text-[10px]',
          )}>
            <span className="text-foreground/75">{formatTime(currentTime)}</span>
            <span className="mx-1 text-muted-foreground/50">/</span>
            <span className="text-muted-foreground/80">{formatTime(duration)}</span>
          </span>
        </div>

        <div
          role="slider"
          aria-valuenow={pct}
          aria-valuemin={0}
          aria-valuemax={100}
          tabIndex={0}
          onClick={onSeekBar}
          className="group/bar relative h-3 -my-1 flex items-center cursor-pointer"
        >
          <div className="relative h-[3px] w-full rounded-full bg-foreground/[0.09] dark:bg-foreground/[0.14] overflow-hidden transition-[height] duration-150 group-hover/bar:h-[4px]">
            <div
              className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-foreground/85 to-foreground transition-[width] duration-100 ease-linear"
              style={{ width: `${pct}%` }}
            />
          </div>
          <div
            className="pointer-events-none absolute top-1/2 -translate-y-1/2 -translate-x-1/2 size-2.5 rounded-full bg-foreground shadow-[0_0_0_2px_hsl(var(--background)),0_2px_4px_rgba(0,0,0,0.2)] opacity-0 scale-50 group-hover/bar:opacity-100 group-hover/bar:scale-100 transition-all duration-150"
            style={{ left: `${pct}%` }}
          />
        </div>
      </div>

      <div className={cn('flex items-center shrink-0', isBar ? 'gap-1' : 'gap-0.5')}>
        <button
          type="button"
          onClick={cycleRate}
          aria-label={`Скорость ${playbackRate}x`}
          className={cn(
            'h-7 min-w-9 px-2 rounded-full items-center justify-center text-[10.5px] font-semibold leading-none tabular-nums',
            'text-muted-foreground hover:text-foreground hover:bg-foreground/[0.06]',
            'active:scale-95 transition-all duration-150',
            isBar ? 'inline-flex' : 'hidden sm:inline-flex',
          )}
        >
          {playbackRate}×
        </button>
        <button
          type="button"
          onClick={() => setMuted((v) => !v)}
          aria-label={muted ? 'Включить звук' : 'Выключить звук'}
          className={cn(
            'size-7 rounded-full items-center justify-center transition-all duration-150 active:scale-95',
            isBar ? 'flex' : 'hidden sm:flex',
            muted
              ? 'text-rose-500 hover:bg-rose-500/10 dark:text-amber-400 dark:hover:bg-amber-500/15'
              : 'text-muted-foreground hover:text-foreground hover:bg-foreground/[0.06]',
          )}
        >
          {muted ? <VolumeX className="size-3.5" /> : <Volume2 className="size-3.5" />}
        </button>
        <button
          type="button"
          onClick={stop}
          aria-label="Закрыть плеер"
          className="size-7 rounded-full flex items-center justify-center text-muted-foreground hover:text-foreground hover:bg-foreground/[0.06] active:scale-95 transition-all duration-150"
        >
          <X className="size-3.5" />
        </button>
      </div>
    </div>
  )
}
