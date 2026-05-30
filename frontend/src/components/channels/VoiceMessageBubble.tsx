import { useMemo } from 'react'
import { Play, Pause } from 'lucide-react'
import { cn } from '@/src/lib/utils'
import { useAppStore } from '@/src/lib/store'
import { useAudioPlayer } from '@/src/lib/audioPlayerStore'
import { downsampleWaveform, generateWaveformBars } from '@/src/lib/audioWaveform'

const BAR_COUNT = 18

const stripQuery = (u: string) => u.split('?')[0]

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
  if (!isFinite(seconds) || seconds < 0) return '0:00'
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
  const {
    track, isPlaying, currentTime, duration: globalDur,
    load, togglePlay, requestSeek,
  } = useAudioPlayer()

  // Presigned S3 URL содержит подпись (?X-Amz-Signature=...), которая может
  // меняться при ререндере. Сравниваем по «чистому» ключу без query-string,
  // чтобы isMine не сбрасывался зря — иначе бабл показывает props.duration
  // (заниженный) вместо globalDur из плеера и прогресс убегает.
  const myKey = stripQuery(audioUrl)
  const isMine = !!track && stripQuery(track.src) === myKey
  const playing = isMine && isPlaying
  const effectiveDur = isMine
    ? Math.max(globalDur, duration, currentTime)
    : duration
  const progress = isMine && effectiveDur > 0 ? Math.min(1, currentTime / effectiveDur) : 0
  const displayTime = isMine && playing ? currentTime : effectiveDur

  const togglePlayback = () => {
    if (!isMine) {
      load({
        id: myKey,
        src: audioUrl,
        title: language === 'ru' ? 'Голосовое сообщение' : 'Voice message',
        duration: duration,
      })
      return
    }
    togglePlay()
  }

  const bars = useMemo(
    () => (waveformData.length > 0
      ? downsampleWaveform(waveformData, BAR_COUNT)
      : generateWaveformBars(myKey, BAR_COUNT)),
    [waveformData, myKey],
  )
  const isBusy = isTranscribing || isTranslating

  const onWaveClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    if (!isMine || effectiveDur <= 0) return
    const rect = e.currentTarget.getBoundingClientRect()
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width))
    requestSeek(ratio * effectiveDur)
  }

  return (
    <div className="w-full max-w-[260px] min-w-[200px]">
      <div className="flex items-center gap-3">
        <button
          type="button"
          onClick={togglePlayback}
          className={cn(
            'size-10 rounded-full flex items-center justify-center shrink-0 transition-all active:scale-90',
            isOwn ? 'bg-primary-foreground/20 text-primary-foreground' : 'bg-primary/10 text-primary',
          )}
        >
          {playing
            ? <Pause className="size-4" strokeWidth={2.5} fill="currentColor" />
            : <Play className="size-4 ml-0.5" strokeWidth={2.5} fill="currentColor" />}
        </button>

        <button
          type="button"
          aria-label="Перемотка"
          className="flex-1 min-w-0 flex items-center gap-[3px] h-8 cursor-pointer"
          onClick={onWaveClick}
        >
          {bars.map((amp, bi) => {
            const barProgress = (bi + 0.5) / bars.length
            const isPlayed = barProgress <= progress
            return (
              <span
                key={`bar-${bi}`}
                className={cn(
                  'flex-1 rounded-full transition-colors duration-150 ease-out',
                  isPlayed
                    ? (isOwn ? 'bg-primary-foreground' : 'bg-primary')
                    : (isOwn ? 'bg-primary-foreground/40' : 'bg-muted-foreground/40'),
                )}
                style={{
                  height: `${Math.round(Math.min(1, Math.max(0.15, amp)) * 100)}%`,
                  minHeight: 3,
                }}
              />
            )
          })}
        </button>

        {onTranscribe && (
          <div className="relative shrink-0">
            {isBusy && (
              <svg className="absolute inset-[-3px] size-[calc(100%+6px)] animate-spin" viewBox="0 0 34 34">
                <circle cx="17" cy="17" r="15" fill="none" stroke={isOwn ? 'rgba(255,255,255,0.3)' : 'hsl(var(--primary) / 0.2)'} strokeWidth="2" />
                <circle cx="17" cy="17" r="15" fill="none" stroke={isOwn ? 'rgba(255,255,255,0.8)' : 'hsl(var(--primary))'} strokeWidth="2" strokeLinecap="round" strokeDasharray="94" strokeDashoffset="70" />
              </svg>
            )}
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); onTranscribe() }}
              className={cn(
                'size-7 rounded-lg flex items-center justify-center transition-all active:scale-90',
                transcription
                  ? (isOwn ? 'bg-primary-foreground/30 text-primary-foreground' : 'bg-primary/20 text-primary')
                  : (isOwn ? 'bg-primary-foreground/10 text-primary-foreground/60 hover:bg-primary-foreground/20' : 'bg-primary/5 text-primary/40 hover:bg-primary/10'),
              )}
              title={transcription ? (language === 'ru' ? 'Скрыть текст' : 'Hide text') : (language === 'ru' ? 'Расшифровать' : 'Transcribe')}
              disabled={isBusy}
            >
              <span className="text-[12px] font-semibold leading-none select-none">A</span>
            </button>
          </div>
        )}
      </div>

      <div className="flex items-center justify-between mt-1 px-1">
        <span className={cn('text-[11px] font-mono tabular-nums', isOwn ? 'text-primary-foreground/40' : 'text-muted-foreground')}>
          {formatTime(displayTime)}
        </span>
      </div>

      {isTranscribing && (
        <div className={cn('mt-2 pt-2 border-t', isOwn ? 'border-primary-foreground/10' : 'border-border')}>
          <span className={cn('text-[12px] italic', isOwn ? 'text-primary-foreground/50' : 'text-muted-foreground')}>
            {language === 'ru' ? 'Расшифровка...' : 'Transcribing...'}
          </span>
        </div>
      )}
      {transcription && !isTranscribing && (
        <div className={cn('mt-2 pt-2 border-t', isOwn ? 'border-primary-foreground/10' : 'border-border')}>
          <p className={cn('text-[13px] leading-relaxed break-words', isOwn ? 'text-primary-foreground/80' : 'text-foreground/70')}>
            {transcription}
          </p>
        </div>
      )}
    </div>
  )
}
