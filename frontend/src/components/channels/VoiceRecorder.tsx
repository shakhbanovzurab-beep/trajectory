import { useState, useEffect, useRef, useCallback } from 'react'
import { Trash2, Pause, Mic, Send } from 'lucide-react'
import { cn } from '@/src/lib/utils'

interface VoiceRecorderProps {
  onSend: (audioBlob: Blob, duration: number, waveformData: number[]) => void
  onCancel: () => void
}

const NUM_BARS = 48

function formatTime(seconds: number) {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins}:${secs.toString().padStart(2, '0')}`
}

export function VoiceRecorder({ onSend, onCancel }: VoiceRecorderProps) {
  const [isPaused, setIsPaused] = useState(false)
  const [elapsedTime, setElapsedTime] = useState(0)
  const [waveformBars, setWaveformBars] = useState<number[]>(() => new Array(NUM_BARS).fill(0.05))

  const mediaRecorderRef = useRef<MediaRecorder | null>(null)
  const audioChunksRef = useRef<Blob[]>([])
  const analyserRef = useRef<AnalyserNode | null>(null)
  const audioContextRef = useRef<AudioContext | null>(null)
  const streamRef = useRef<MediaStream | null>(null)
  const animFrameRef = useRef<number>(0)
  const timerRef = useRef<number>(0)
  const waveformHistoryRef = useRef<number[][]>([])
  const activeRef = useRef(true)
  const isPausedRef = useRef(false)
  const onCancelRef = useRef(onCancel)
  const onSendRef = useRef(onSend)
  onCancelRef.current = onCancel
  onSendRef.current = onSend


  const stopWaveform = useCallback(() => {
    if (animFrameRef.current) {
      cancelAnimationFrame(animFrameRef.current)
      animFrameRef.current = 0
    }
  }, [])

  const stopTimer = useCallback(() => {
    if (timerRef.current) {
      clearInterval(timerRef.current)
      timerRef.current = 0
    }
  }, [])

  const startWaveformAnimation = useCallback(() => {
    stopWaveform()
    const analyser = analyserRef.current
    if (!analyser) return
    const dataArray = new Uint8Array(analyser.frequencyBinCount)
    const animate = () => {
      if (!activeRef.current) return
      analyser.getByteFrequencyData(dataArray)
      const bars: number[] = []
      const step = Math.max(1, Math.floor(dataArray.length / NUM_BARS))
      for (let i = 0; i < NUM_BARS; i++) {
        const idx = Math.min(i * step, dataArray.length - 1)
        bars.push(Math.max(0.05, dataArray[idx] / 255))
      }
      setWaveformBars(bars)
      waveformHistoryRef.current.push(bars)
      animFrameRef.current = requestAnimationFrame(animate)
    }
    animate()
  }, [stopWaveform])

  const startTimer = useCallback(() => {
    stopTimer()
    timerRef.current = window.setInterval(() => {
      if (activeRef.current && !isPausedRef.current) {
        setElapsedTime((prev) => prev + 1)
      }
    }, 1000)
  }, [stopTimer])

  const cleanupResources = useCallback(() => {
    stopWaveform()
    stopTimer()
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      try { mediaRecorderRef.current.stop() } catch {}
    }
    mediaRecorderRef.current = null
    streamRef.current?.getTracks().forEach((t) => t.stop())
    streamRef.current = null
    if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
      try { audioContextRef.current.close() } catch {}
    }
    audioContextRef.current = null
  }, [stopWaveform, stopTimer])

  useEffect(() => {
    let isActive = true
    activeRef.current = true

    const startRecording = async () => {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          audio: { echoCancellation: true, noiseSuppression: true, sampleRate: 48000 },
        })
        if (!isActive) { stream.getTracks().forEach((t) => t.stop()); return }
        streamRef.current = stream

        const audioContext = new AudioContext({ sampleRate: 48000 })
        audioContextRef.current = audioContext
        const source = audioContext.createMediaStreamSource(stream)
        const analyser = audioContext.createAnalyser()
        analyser.fftSize = 256
        analyser.smoothingTimeConstant = 0.7
        source.connect(analyser)
        analyserRef.current = analyser

        const mimeType = MediaRecorder.isTypeSupported('audio/webm;codecs=opus')
          ? 'audio/webm;codecs=opus'
          : MediaRecorder.isTypeSupported('audio/webm') ? 'audio/webm'
          : MediaRecorder.isTypeSupported('audio/mp4') ? 'audio/mp4' : ''

        const opts: MediaRecorderOptions = { audioBitsPerSecond: 128000 }
        if (mimeType) opts.mimeType = mimeType

        const mr = new MediaRecorder(stream, opts)
        mediaRecorderRef.current = mr
        audioChunksRef.current = []

        mr.ondataavailable = (e) => { if (e.data.size > 0) audioChunksRef.current.push(e.data) }
        mr.start()
        startWaveformAnimation()
        startTimer()
      } catch {
        if (isActive) onCancelRef.current()
      }
    }
    // react-doctor-disable-next-line react-doctor/no-initialize-state -- async/derived server data or DOM measurement, not statically initialisable
    startRecording()

    return () => {
      isActive = false
      activeRef.current = false
      cleanupResources()
    }
  // react-doctor-disable-next-line react-doctor/exhaustive-deps -- intentional effect (data load / livekit / auth / media / mount-only)
  }, []) // eslint_disable-line react-hooks/exhaustive-deps

  const handlePause = () => {
    isPausedRef.current = true
    setIsPaused(true)
    stopTimer()
    stopWaveform()
    const mr = mediaRecorderRef.current
    if (mr && mr.state === 'recording') try { mr.pause() } catch {}
  }

  const handleResume = () => {
    isPausedRef.current = false
    setIsPaused(false)
    const mr = mediaRecorderRef.current
    if (mr && mr.state === 'paused') try { mr.resume() } catch {}
    startWaveformAnimation()
    startTimer()
  }

  const handleDelete = () => {
    cleanupResources()
    onCancel()
  }

  const handleSend = () => {
    const mr = mediaRecorderRef.current
    if (!mr) return
    stopWaveform()
    stopTimer()

    const duration = elapsedTime
    const history = waveformHistoryRef.current
    const finalWaveform: number[] = new Array(NUM_BARS).fill(0.05)
    if (history.length > 0) {
      const step = Math.max(1, Math.floor(history.length / NUM_BARS))
      for (let i = 0; i < NUM_BARS; i++) {
        const idx = Math.min(i * step, history.length - 1)
        const snapshot = history[idx]
        const avg = snapshot.reduce((s, v) => s + v, 0) / snapshot.length
        finalWaveform[i] = Math.max(0.08, avg)
      }
    }

    mr.ondataavailable = (e) => { if (e.data.size > 0) audioChunksRef.current.push(e.data) }
    mr.onstop = () => {
      const mime = mr.mimeType || 'audio/webm'
      const blob = new Blob(audioChunksRef.current, { type: mime })
      streamRef.current?.getTracks().forEach((t) => t.stop())
      if (audioContextRef.current && audioContextRef.current.state !== 'closed') {
        try { audioContextRef.current.close() } catch {}
      }
      onSendRef.current(blob, duration, finalWaveform)
    }

    if (mr.state !== 'inactive') {
      mr.stop()
    } else {
      const mime = mr.mimeType || 'audio/webm'
      const blob = new Blob(audioChunksRef.current, { type: mime })
      onSendRef.current(blob, duration, finalWaveform)
    }
  }

  return (
    <div className="flex items-center gap-2 w-full animate-in fade-in duration-200">
      {/* Delete */}
      <button type="button" onClick={handleDelete} className="p-2 text-destructive hover:text-destructive/80 transition-all active:scale-90 shrink-0">
        <Trash2 className="size-5" />
      </button>

      {/* Waveform + timer */}
      <div className="flex-1 flex items-center gap-2 bg-muted rounded-xl px-3 py-2.5 min-h-[42px]">
        {!isPaused ? (
          <div className="flex items-center gap-2 shrink-0">
            <div className="size-2 rounded-full bg-red-500 animate-pulse" />
            <span className="text-xs font-mono tabular-nums text-muted-foreground">{formatTime(elapsedTime)}</span>
          </div>
        ) : (
          <div className="flex items-center gap-2 shrink-0">
            <div className="size-2 rounded-full bg-primary" />
            <span className="text-xs font-mono tabular-nums text-muted-foreground">{formatTime(elapsedTime)}</span>
          </div>
        )}

        <div className="flex-1 flex items-center justify-center gap-[1.5px] h-5 overflow-hidden">
          {waveformBars.map((amp, bi) => (
            <div
              key={`bar-${bi}`}
              className={cn("flex-1 min-w-[1.5px] max-w-[3px] rounded-full transition-[height] duration-75", isPaused ? "bg-muted-foreground/20" : "bg-primary/50")}
              style={{ height: `${Math.max(2, amp * 22)}px` }}
            />
          ))}
        </div>
      </div>

      {/* Pause/Resume */}
      <button type="button"
        onClick={isPaused ? handleResume : handlePause}
        className="p-2 text-muted-foreground hover:text-foreground transition-all active:scale-90 shrink-0"
      >
        {isPaused ? <Mic className="size-5" /> : <Pause className="size-5" />}
      </button>

      {/* Send */}
      <button type="button"
        onClick={handleSend}
        className="size-9 rounded-xl bg-primary text-primary-foreground flex items-center justify-center transition-all active:scale-90 shrink-0"
      >
        <Send className="size-4" />
      </button>
    </div>
  )
}
