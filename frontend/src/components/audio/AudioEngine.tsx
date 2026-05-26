import { useEffect, useRef } from 'react'
import { useAudioPlayer } from '@/src/lib/audioPlayerStore'

/** Singleton audio element. Mount once per Layout. */
export default function AudioEngine() {
  const {
    track, isPlaying, playbackRate, seekTo,
    setIsPlaying, setCurrentTime, setDuration, consumeSeek,
  } = useAudioPlayer()
  const audioRef = useRef<HTMLAudioElement>(null)
  const fixedRef = useRef(false)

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

    // Точная длительность через backend ffprobe (CORS у S3 не настроен).
    let cancelled = false
    ;(async () => {
      try {
        const url = new URL(track.src, window.location.origin)
        const m = url.pathname.match(/^\/[^/]+\/(.+)$/)
        const key = m ? m[1] : null
        if (!key) return
        const token = localStorage.getItem('auth_token')
        const apiRes = await fetch(`/api/audio/duration?key=${encodeURIComponent(key)}`, {
          headers: token ? { Authorization: `Bearer ${token}` } : {},
        })
        if (!apiRes.ok) return
        const data = await apiRes.json()
        if (!cancelled && typeof data.duration === 'number' && data.duration > 0) {
          setDuration(data.duration)
        }
      } catch { /* event-based fallback */ }
    })()

    return () => { cancelled = true }
    // eslint-disable-next-line react-hooks/exhaustive-deps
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

  return (
    <audio
      ref={audioRef}
      preload="metadata"
      className="hidden"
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
  )
}
