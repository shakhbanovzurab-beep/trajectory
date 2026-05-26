import { useMemo, useState } from 'react'
import { Pause, Play, Volume2, VolumeX, X } from 'lucide-react'
import { useAudioPlayer } from '@/src/lib/audioPlayerStore'
import { cn } from '@/src/lib/utils'

const RATES = [1, 1.25, 1.5, 2]
const BAR_COUNT_INLINE = 32
const BAR_COUNT_BAR = 48

function formatTime(s: number): string {
  if (!isFinite(s) || s < 0) return '0:00'
  const m = Math.floor(s / 60)
  const sec = Math.floor(s % 60)
  return `${m}:${sec.toString().padStart(2, '0')}`
}

function hashString(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

interface BarShape { id: string; h: number }

function genBars(seed: string, count: number): BarShape[] {
  let x = hashString(seed) || 1
  const out: BarShape[] = []
  for (let i = 0; i < count; i++) {
    x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff
    const r = x / 0x7fffffff
    const t = i / (count - 1)
    const envelope = Math.sin(t * Math.PI) * 0.45 + 0.55
    const h = Math.min(1, 0.18 + r * 0.55 + envelope * 0.25)
    out.push({ id: `${seed}-${i}`, h })
  }
  return out
}

interface Props {
  variant?: 'inline' | 'bar'
}

/** UI for the global player. Audio element lives in <AudioEngine />.
 *  Waveform-style: bars fill left→right as playback progresses; no container chrome.
 */
export default function GlobalAudioPlayer({ variant = 'inline' }: Props) {
  const {
    track, isPlaying, currentTime, duration, playbackRate,
    togglePlay, setRate, stop, requestSeek,
  } = useAudioPlayer()
  const [muted, setMuted] = useState(false)

  const isBar = variant === 'bar'
  const seed = track?.id || track?.title || 'voice'
  const bars = useMemo(
    () => genBars(seed, isBar ? BAR_COUNT_BAR : BAR_COUNT_INLINE),
    [seed, isBar],
  )

  if (!track) return null

  const live = Math.max(duration, currentTime, 1)
  const progress = Math.min(1, currentTime / live)

  const onSeekBars = (e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    requestSeek(ratio * live)
  }

  const cycleRate = () => {
    const idx = RATES.indexOf(playbackRate)
    setRate(RATES[(idx + 1) % RATES.length])
  }

  return (
    <div
      className={cn(
        'items-center',
        isBar
          ? 'lg:hidden flex w-full h-12 px-4 gap-3 bg-background/85 backdrop-blur-xl backdrop-saturate-150 border-b border-border/40 sticky top-14 z-30'
          : 'hidden lg:flex flex-1 min-w-0 max-w-md mx-3 h-10 gap-3 items-center',
      )}
    >
      <button
        type="button"
        onClick={togglePlay}
        aria-label={isPlaying ? 'Пауза' : 'Воспроизвести'}
        className={cn(
          'rounded-full bg-foreground text-background flex items-center justify-center shrink-0',
          'transition-transform duration-200 ease-out hover:scale-110 active:scale-90',
          'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-foreground/40 focus-visible:ring-offset-2 focus-visible:ring-offset-background',
          isBar ? 'size-9' : 'size-7',
        )}
      >
        {isPlaying
          ? <Pause className={cn(isBar ? 'size-3.5' : 'size-3')} fill="currentColor" />
          : <Play className={cn('ml-[1.5px]', isBar ? 'size-3.5' : 'size-3')} fill="currentColor" />}
      </button>

      <div className="flex-1 min-w-0 flex flex-col gap-0.5">
        <div
          role="slider"
          aria-valuenow={Math.round(progress * 100)}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-label="Позиция воспроизведения"
          tabIndex={0}
          onClick={onSeekBars}
          className={cn(
            'flex items-center gap-[2px] cursor-pointer w-full',
            isBar ? 'h-6' : 'h-4',
          )}
        >
          {bars.map((b, i) => {
            const t = (i + 0.5) / bars.length
            const active = t <= progress
            return (
              <span
                key={b.id}
                className={cn(
                  'flex-1 rounded-full transition-[background-color,transform] duration-150 ease-out origin-center',
                  active
                    ? 'bg-foreground'
                    : 'bg-foreground/20 dark:bg-foreground/25',
                )}
                style={{
                  height: `${Math.round(b.h * 100)}%`,
                  minHeight: 2,
                }}
              />
            )
          })}
        </div>
        <div className={cn(
          'tabular-nums font-medium leading-none flex items-center gap-1.5',
          isBar ? 'text-[10.5px]' : 'text-[9.5px] hidden sm:flex',
        )}>
          <span className="text-foreground/75">{formatTime(currentTime)}</span>
          <span className="text-muted-foreground/40">·</span>
          <span className="text-muted-foreground/70">{formatTime(duration)}</span>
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
