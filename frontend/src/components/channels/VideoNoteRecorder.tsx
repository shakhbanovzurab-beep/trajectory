import { useState, useEffect, useRef, useCallback } from 'react'
import { Trash2, Pause, Play, Send } from 'lucide-react'
import { cn } from '@/src/lib/utils'

interface VideoNoteRecorderProps {
  onSend: (videoBlob: Blob, duration: number, thumbnail: string) => void
  onCancel: () => void
}

const MAX_DURATION = 60
const RING_RADIUS = 72
const RING_CIRCUMFERENCE = 2 * Math.PI * RING_RADIUS
const VIEW_SIZE = 160

const formatTime = (s: number) => `${Math.floor(s / 60)}:${(s % 60).toString().padStart(2, '0')}`

export function VideoNoteRecorder({ onSend, onCancel }: VideoNoteRecorderProps) {
  const [st, setSt] = useState({ phase: 'recording' as 'recording' | 'paused' | 'stopped', elapsed: 0, previewUrl: null as string | null, playing: false, playback: 0 })
  const recordingState = st.phase
  const setRecordingState = (v: 'recording' | 'paused' | 'stopped') => setSt(s => ({ ...s, phase: v }))
  const elapsedTime = st.elapsed
  const setElapsedTime = (v: number | ((p: number) => number)) => setSt(s => ({ ...s, elapsed: typeof v === 'function' ? v(s.elapsed) : v }))
  const previewUrl = st.previewUrl
  const setPreviewUrl = (v: string | null) => setSt(s => ({ ...s, previewUrl: v }))
  const isPreviewPlaying = st.playing
  const setIsPreviewPlaying = (v: boolean) => setSt(s => ({ ...s, playing: v }))
  const playbackTime = st.playback
  const setPlaybackTime = (v: number) => setSt(s => ({ ...s, playback: v }))

  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const videoChunksRef = useRef<Blob[]>([])
  const streamRef = useRef<MediaStream | null>(null)
  const videoPreviewRef = useRef<HTMLVideoElement | null>(null)
  const playbackVideoRef = useRef<HTMLVideoElement | null>(null)
  const timerRef = useRef<number>(0)
  const activeRef = useRef(true)
  const recordingStateRef = useRef<'recording' | 'paused' | 'stopped'>('recording')
  const elapsedRef = useRef(0)
  const thumbnailRef = useRef('')
  const videoBlobRef = useRef<Blob | null>(null)
  const animFrameRef = useRef<number>(0)
  const onCancelRef = useRef(onCancel)
  const onSendRef = useRef(onSend)
  onCancelRef.current = onCancel
  onSendRef.current = onSend

  const stopTimer = useCallback(() => {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = 0 }
  }, [])

  const cleanup = useCallback(() => {
    stopTimer()
    cancelAnimationFrame(animFrameRef.current)
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try { mediaRecorderRef.current.stop() } catch {}
    }
    mediaRecorderRef.current = null
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
  }, [stopTimer])

  const captureThumbnail = useCallback((): string => {
    const video = videoPreviewRef.current
    if (!video) return ''
    const canvas = document.createElement('canvas')
    canvas.width = 240; canvas.height = 240
    const ctx = canvas.getContext('2d')
    if (!ctx) return ''
    const size = Math.min(video.videoWidth, video.videoHeight)
    const sx = (video.videoWidth - size) / 2
    const sy = (video.videoHeight - size) / 2
    ctx.drawImage(video, sx, sy, size, size, 0, 0, 240, 240)
    return canvas.toDataURL('image/jpeg', 0.7)
  }, [])

  const finalizeRecording = useCallback(() => {
    const mr = mediaRecorderRef.current
    if (!mr) return
    stopTimer()
    thumbnailRef.current = captureThumbnail()

    mr.ondataavailable = (e) => { if (e.data.size > 0) videoChunksRef.current.push(e.data) }
    mr.onstop = () => {
      const blob = new Blob(videoChunksRef.current, { type: mr.mimeType || 'video/webm' })
      videoBlobRef.current = blob
      setPreviewUrl(URL.createObjectURL(blob))
      streamRef.current?.getTracks().forEach((t) => t.stop())
      recordingStateRef.current = 'stopped'
      setRecordingState('stopped')
    }
    if (mr.state !== 'inactive') mr.stop()
  }, [stopTimer, captureThumbnail])

  const startTimer = useCallback(() => {
    stopTimer()
    timerRef.current = window.setInterval(() => {
      if (activeRef.current && recordingStateRef.current === 'recording') {
        elapsedRef.current += 1
        setElapsedTime(elapsedRef.current)
        if (elapsedRef.current >= MAX_DURATION) finalizeRecording()
      }
    }, 1000)
  }, [stopTimer, finalizeRecording])

  useEffect(() => {
    let isActive = true
    activeRef.current = true

    const startRecording = async () => {
      try {
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('Камера недоступна. Откройте сайт по HTTPS или в обычном браузере.')
        }
        let stream: MediaStream
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: { facingMode: 'user', width: { ideal: 480 }, height: { ideal: 480 }, frameRate: { ideal: 30 } },
            audio: { echoCancellation: true, noiseSuppression: true, sampleRate: 48000 },
          })
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true })
        }
        if (!isActive) { stream.getTracks().forEach((t) => t.stop()); return }
        streamRef.current = stream
        if (videoPreviewRef.current) {
          videoPreviewRef.current.srcObject = stream
          try { await videoPreviewRef.current.play() } catch {}
        }

        const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus')
          ? 'video/webm;codecs=vp9,opus'
          : MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus') ? 'video/webm;codecs=vp8,opus'
          : MediaRecorder.isTypeSupported('video/webm') ? 'video/webm'
          : MediaRecorder.isTypeSupported('video/mp4') ? 'video/mp4' : ''

        const opts: MediaRecorderOptions = { videoBitsPerSecond: 1_000_000, audioBitsPerSecond: 128_000 }
        if (mimeType) opts.mimeType = mimeType

        const mr = new MediaRecorder(stream, opts)
        mediaRecorderRef.current = mr
        videoChunksRef.current = []
        mr.ondataavailable = (e) => { if (e.data.size > 0) videoChunksRef.current.push(e.data) }
        mr.start()
        startTimer()
      } catch (err) {
        if (isActive) {
          const e = err as { name?: string; message?: string }
          const name = e?.name || ''
          const reason = name === 'NotAllowedError' ? 'Доступ к камере запрещён. Разрешите доступ в настройках.'
            : name === 'NotFoundError' ? 'Камера не найдена.'
            : name === 'NotReadableError' ? 'Камера занята другим приложением.'
            : e?.message || 'Не удалось включить камеру.'
          alert(reason)
          onCancelRef.current()
        }
      }
    }
    // react-doctor-disable-next-line react-doctor/no-initialize-state -- async/derived server data or DOM measurement, not statically initialisable
    startRecording()

    return () => { isActive = false; activeRef.current = false; cleanup() }
  // react-doctor-disable-next-line react-doctor/exhaustive-deps -- intentional effect (data load / livekit / auth / media / mount-only)
  }, []) // eslint_disable-line react-hooks/exhaustive-deps

  const handlePause = () => {
    stopTimer()
    recordingStateRef.current = 'paused'
    setRecordingState('paused')
    const mr = mediaRecorderRef.current
    if (mr && mr.state === 'recording') try { mr.pause() } catch {}
  }

  const handleResume = () => {
    recordingStateRef.current = 'recording'
    setRecordingState('recording')
    const mr = mediaRecorderRef.current
    if (mr && mr.state === 'paused') try { mr.resume() } catch {}
    startTimer()
  }

  const handleSend = () => {
    if (recordingState === 'stopped' && videoBlobRef.current) {
      onSend(videoBlobRef.current, elapsedRef.current, thumbnailRef.current)
      return
    }
    const mr = mediaRecorderRef.current
    if (!mr) return
    stopTimer()
    const duration = elapsedRef.current
    const thumbnail = captureThumbnail()

    mr.ondataavailable = (e) => { if (e.data.size > 0) videoChunksRef.current.push(e.data) }
    mr.onstop = () => {
      const blob = new Blob(videoChunksRef.current, { type: mr.mimeType || 'video/webm' })
      streamRef.current?.getTracks().forEach((t) => t.stop())
      onSend(blob, duration, thumbnail)
    }
    if (mr.state !== 'inactive') mr.stop()
  }

  const handleDelete = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl)
    cleanup()
    onCancel()
  }

  const trackPlayback = useCallback(() => {
    const v = playbackVideoRef.current
    if (!v) return
    const update = () => {
      if (v.paused || v.ended) return
      setPlaybackTime(v.currentTime)
      animFrameRef.current = requestAnimationFrame(update)
    }
    update()
  }, [])

  const togglePreview = () => {
    const v = playbackVideoRef.current
    if (!v) return
    if (isPreviewPlaying) {
      v.pause(); cancelAnimationFrame(animFrameRef.current); setIsPreviewPlaying(false)
    } else {
      v.play().then(() => { setIsPreviewPlaying(true); trackPlayback() }).catch(() => {})
    }
  }

  const progress = recordingState === 'stopped'
    ? (isPreviewPlaying ? playbackTime / (elapsedRef.current || MAX_DURATION) : 1)
    : elapsedTime / MAX_DURATION
  const dashOffset = RING_CIRCUMFERENCE * (1 - progress)
  const displayTime = recordingState === 'stopped' && isPreviewPlaying ? Math.floor(playbackTime) : elapsedTime

  return (
    <div className="flex flex-col items-center gap-3 animate-in fade-in zoom-in-95 duration-300 py-2">
      {/* Circular video with progress ring */}
      <div className="relative" style={{ width: VIEW_SIZE, height: VIEW_SIZE }}>
        <svg className="absolute inset-0 -rotate-90 size-full" viewBox={`0 0 ${VIEW_SIZE} ${VIEW_SIZE}`}>
          <circle cx={VIEW_SIZE / 2} cy={VIEW_SIZE / 2} r={RING_RADIUS} fill="none" stroke="hsl(var(--muted))" strokeWidth="3" />
          <circle cx={VIEW_SIZE / 2} cy={VIEW_SIZE / 2} r={RING_RADIUS} fill="none" stroke="hsl(var(--primary))" strokeWidth="3" strokeLinecap="round" strokeDasharray={RING_CIRCUMFERENCE} strokeDashoffset={dashOffset} className="transition-[stroke-dashoffset] duration-1000 ease-linear" />
        </svg>

        {recordingState !== 'stopped' && (
          <video aria-label="Видео" ref={videoPreviewRef} autoPlay muted playsInline className="absolute inset-[3px] rounded-full object-cover bg-gray-950" style={{ width: VIEW_SIZE - 6, height: VIEW_SIZE - 6, transform: 'scaleX(-1)' }} ><track kind="captions" /></video>
        )}

        {recordingState === 'stopped' && previewUrl && (
          <video aria-label="Видео" ref={playbackVideoRef} src={previewUrl} playsInline loop onClick={togglePreview} className="absolute inset-[3px] rounded-full object-cover bg-gray-950 cursor-pointer" style={{ width: VIEW_SIZE - 6, height: VIEW_SIZE - 6, transform: 'scaleX(-1)' }} ><track kind="captions" /></video>
        )}

        {recordingState === 'recording' && (
          <div className="absolute top-3 right-3">
            <div className="size-2.5 rounded-full bg-red-500 animate-pulse" />
          </div>
        )}

        {recordingState === 'paused' && (
          <div className="absolute inset-[3px] rounded-full bg-black/40 flex items-center justify-center">
            <div className="size-3 rounded-full bg-primary" />
          </div>
        )}

        {recordingState === 'stopped' && !isPreviewPlaying && (
          <button type="button" className="absolute inset-[3px] rounded-full bg-black/30 flex items-center justify-center cursor-pointer" aria-label="Play preview" onClick={togglePreview}>
            <div className="size-10 rounded-full bg-white/20 backdrop-blur-sm flex items-center justify-center">
              <Play className="size-5 text-white ml-0.5" fill="white" />
            </div>
          </button>
        )}
      </div>

      {/* Timer */}
      <span className="text-sm font-mono tabular-nums text-muted-foreground">
        {formatTime(displayTime)} / {formatTime(recordingState === 'stopped' ? elapsedRef.current : MAX_DURATION)}
      </span>

      {/* Controls */}
      <div className="flex items-center gap-4">
        <button type="button" onClick={handleDelete} className="p-2.5 text-destructive hover:text-destructive/80 transition-all active:scale-90">
          <Trash2 className="size-5" />
        </button>

        {recordingState === 'stopped' ? (
          <button type="button" onClick={togglePreview} className="p-2.5 text-muted-foreground hover:text-foreground transition-all active:scale-90">
            {isPreviewPlaying ? <Pause className="size-5" /> : <Play className="size-5" />}
          </button>
        ) : (
          <button type="button" onClick={recordingState === 'recording' ? handlePause : handleResume} className="p-2.5 text-muted-foreground hover:text-foreground transition-all active:scale-90">
            {recordingState === 'recording' ? <Pause className="size-5" /> : <Play className="size-5" />}
          </button>
        )}

        <button type="button" onClick={handleSend} className="size-11 rounded-full bg-primary text-primary-foreground flex items-center justify-center transition-all active:scale-90 shadow-lg">
          <Send className="size-5" />
        </button>
      </div>
    </div>
  )
}
