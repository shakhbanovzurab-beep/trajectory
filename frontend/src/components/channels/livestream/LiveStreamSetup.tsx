import { useReducer, useRef, useEffect } from 'react'
import { Radio, X, MonitorUp, Smartphone, Calendar, Clock } from 'lucide-react'
import { cn } from '@/src/lib/utils'
import { api } from '@/src/lib/api'
import { toast } from 'sonner'

interface Props {
  channelName: string
  slug: string
  ru: boolean
  onStart: (title: string, sourceType: 'device' | 'rtmp') => void
  onClose: () => void
}

type Mode = 'now' | 'schedule'

interface SetupState {
  title: string
  source: 'device' | 'rtmp'
  mode: Mode
  scheduledAt: string
  scheduling: boolean
}

const INITIAL_SETUP: SetupState = {
  title: '', source: 'device', mode: 'now', scheduledAt: '', scheduling: false,
}

function setupReducer(s: SetupState, a: Partial<SetupState>): SetupState {
  return { ...s, ...a }
}

export default function LiveStreamSetup({ channelName, slug, ru, onStart, onClose }: Props) {
  const [st, setSt] = useReducer(setupReducer, INITIAL_SETUP)
  const { title, source, mode, scheduledAt, scheduling } = st
  const displayTitle = title || channelName
  const previewRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)

  const handleSchedule = async () => {
    if (!scheduledAt || !displayTitle.trim()) return
    setSt({ scheduling: true })
    try {
      const [datePart, timePart] = scheduledAt.split('T')
      const [y, mo, d] = datePart.split('-').map(Number)
      const [h, mi] = timePart.split(':').map(Number)
      const iso = new Date(y, mo - 1, d, h, mi, 0, 0).toISOString()
      await api.scheduleBroadcast(slug, displayTitle.trim(), iso)
      toast.success(ru ? 'Трансляция запланирована' : 'Stream scheduled')
      onClose()
    } catch (err: any) {
      toast.error(err?.message || 'Failed to schedule')
    } finally {
      setSt({ scheduling: false })
    }
  }

  // react-doctor-disable-next-line react-doctor/exhaustive-deps -- intentional effect (data load / livekit / auth / media / mount-only)
  useEffect(() => {
    if (source !== 'device' || mode !== 'now') return
    let cancelled = false
    navigator.mediaDevices.getUserMedia({ video: true, audio: false }).then(stream => {
      if (cancelled) { stream.getTracks().forEach(t => t.stop()); return }
      streamRef.current = stream
      if (previewRef.current) previewRef.current.srcObject = stream
    }).catch(() => {})
    return () => {
      cancelled = true
      streamRef.current?.getTracks().forEach(t => t.stop())
      streamRef.current = null
    }
  }, [source, mode])

  return (
    <div className="flex flex-col gap-4 p-4">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-sm flex items-center gap-2">
          <Radio className="size-4 text-red-500" />
          {ru ? 'Трансляция' : 'Live Stream'}
        </h3>
        <button type="button" onClick={onClose} className="size-7 flex items-center justify-center rounded-full hover:bg-muted">
          <X className="size-4" />
        </button>
      </div>

      <div className="flex gap-2">
        <SourceButton
          active={mode === 'now'}
          icon={<Radio className="size-4" />}
          label={ru ? 'Сейчас' : 'Now'}
          onClick={() => setSt({ mode: 'now' })}
        />
        <SourceButton
          active={mode === 'schedule'}
          icon={<Calendar className="size-4" />}
          label={ru ? 'Запланировать' : 'Schedule'}
          onClick={() => setSt({ mode: 'schedule' })}
        />
      </div>

      <label className="sr-only" htmlFor="stream-title">{ru ? 'Название эфира' : 'Stream title'}</label>
      <input
        id="stream-title"
        value={displayTitle}
        onChange={e => setSt({ title: e.target.value })}
        placeholder={ru ? 'Название эфира' : 'Stream title'}
        className="w-full bg-muted rounded-lg px-3 py-2 text-sm outline-none"
      />

      {mode === 'now' && (
        <>
          <div className="flex gap-2">
            <SourceButton
              active={source === 'device'}
              icon={<Smartphone className="size-4" />}
              label={ru ? 'С устройства' : 'Device'}
              onClick={() => setSt({ source: 'device' })}
            />
            <SourceButton
              active={source === 'rtmp'}
              icon={<MonitorUp className="size-4" />}
              label="OBS / RTMP"
              onClick={() => setSt({ source: 'rtmp' })}
            />
          </div>

          {source === 'device' && (
            <div className="rounded-xl bg-black/90 aspect-video overflow-hidden relative">
              <video aria-label="Видео" ref={previewRef} autoPlay muted playsInline className="size-full object-cover scale-x-[-1]" ><track kind="captions" /></video>
              <div className="absolute inset-0 flex items-center justify-center text-white/40 text-xs pointer-events-none">
                {ru ? 'Превью камеры' : 'Camera preview'}
              </div>
            </div>
          )}

          {source === 'rtmp' && (
            <div className="rounded-xl bg-muted/50 p-3 text-xs text-muted-foreground space-y-1">
              <p>{ru ? 'После нажатия «В эфир» вы получите RTMP URL и ключ для OBS/Streamlabs' : 'After clicking "Go Live" you\'ll get RTMP URL and stream key for OBS/Streamlabs'}</p>
            </div>
          )}
        </>
      )}

      {mode === 'schedule' && (
        <div className="space-y-2">
          <label htmlFor="stream-scheduled-at" className="flex items-center gap-2 text-xs text-muted-foreground">
            <Clock className="size-3.5" />
            {ru ? 'Дата и время начала' : 'Start date & time'}
          </label>
          <input
            id="stream-scheduled-at"
            type="datetime-local"
            value={scheduledAt}
            onChange={e => setSt({ scheduledAt: e.target.value })}
            className="w-full bg-muted rounded-lg px-3 py-2 text-sm outline-none"
          />
        </div>
      )}

      {mode === 'now' ? (
        <button type="button"
          onClick={() => { if (displayTitle.trim()) onStart(displayTitle.trim(), source) }}
          disabled={!displayTitle.trim()}
          className="w-full py-2.5 rounded-xl bg-red-500 text-white text-sm font-semibold hover:bg-red-600 transition-colors disabled:opacity-40"
        >
          {ru ? 'В эфир' : 'Go Live'}
        </button>
      ) : (
        <button type="button"
          onClick={handleSchedule}
          disabled={!displayTitle.trim() || !scheduledAt || scheduling}
          className="w-full py-2.5 rounded-xl bg-primary text-primary-foreground text-sm font-semibold hover:bg-primary/90 transition-colors disabled:opacity-40"
        >
          {scheduling ? (ru ? 'Сохранение...' : 'Saving...') : (ru ? 'Запланировать' : 'Schedule')}
        </button>
      )}
    </div>
  )
}

function SourceButton({ active, icon, label, onClick }: {
  active: boolean; icon: React.ReactNode; label: string; onClick: () => void
}) {
  return (
    <button type="button"
      onClick={onClick}
      className={cn(
        "flex-1 flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-medium transition-colors",
        active ? "bg-primary/10 text-primary border border-primary/30" : "bg-muted text-muted-foreground hover:bg-muted/80",
      )}
    >
      {icon} {label}
    </button>
  )
}
