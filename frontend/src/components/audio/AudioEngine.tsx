import { useEffect, useRef } from 'react'
import { useAudioPlayer } from '@/src/lib/audioPlayerStore'
import { getAudio, getCurrentSrc } from '@/src/lib/audioController'

/** Привязывает события глобального audio-элемента к стору.
 *  Сам audio-элемент создаётся в audioController (singleton, вне React),
 *  чтобы play() мог вызываться синхронно в onClick-handler'ах
 *  (требование Safari autoplay-policy).
 */
export default function AudioEngine() {
  const setIsPlaying = useAudioPlayer((s) => s.setIsPlaying)
  const setCurrentTime = useAudioPlayer((s) => s.setCurrentTime)
  const setDuration = useAudioPlayer((s) => s.setDuration)
  const track = useAudioPlayer((s) => s.track)
  const fixedRef = useRef(false)
  const probedSrcRef = useRef<string | null>(null)

  // 1) Слушаем события audio
  useEffect(() => {
    const audio = getAudio()

    const resolveDur = (): number => {
      const fromAudio = isFinite(audio.duration) && audio.duration > 0 ? audio.duration : 0
      const fromSeekable = audio.seekable && audio.seekable.length > 0
        ? audio.seekable.end(audio.seekable.length - 1) : 0
      return Math.max(fromAudio, fromSeekable, audio.currentTime)
    }

    const onPlay = () => setIsPlaying(true)
    const onPause = () => setIsPlaying(false)
    const onEnd = () => { setIsPlaying(false); setCurrentTime(0) }
    const onTime = () => {
      setCurrentTime(audio.currentTime)
      const real = resolveDur()
      if (real > 0) setDuration(real)
    }
    const onMeta = () => {
      const real = resolveDur()
      if (real > 0) setDuration(real)
      // WebM-hack: если audio.duration=Infinity, провоцируем durationchange
      if (!fixedRef.current && (audio.duration === Infinity || !isFinite(audio.duration))) {
        fixedRef.current = true
        const onTu = () => {
          audio.removeEventListener('timeupdate', onTu)
          const fixed = resolveDur()
          if (fixed > 0) setDuration(fixed)
          try { audio.currentTime = 0 } catch { /* noop */ }
        }
        audio.addEventListener('timeupdate', onTu)
        try { audio.currentTime = 1e101 } catch { /* noop */ }
      }
    }
    const onDur = () => { const r = resolveDur(); if (r > 0) setDuration(r) }

    audio.addEventListener('play', onPlay)
    audio.addEventListener('pause', onPause)
    audio.addEventListener('ended', onEnd)
    audio.addEventListener('timeupdate', onTime)
    audio.addEventListener('loadedmetadata', onMeta)
    audio.addEventListener('durationchange', onDur)

    return () => {
      audio.removeEventListener('play', onPlay)
      audio.removeEventListener('pause', onPause)
      audio.removeEventListener('ended', onEnd)
      audio.removeEventListener('timeupdate', onTime)
      audio.removeEventListener('loadedmetadata', onMeta)
      audio.removeEventListener('durationchange', onDur)
    }
  }, [setIsPlaying, setCurrentTime, setDuration])

  // 2) При смене трека сбрасываем WebM-hack и пробитем backend ffprobe.
  useEffect(() => {
    if (!track) return
    fixedRef.current = false
    const src = getCurrentSrc()
    if (!src || src === probedSrcRef.current) return
    probedSrcRef.current = src

    let cancelled = false
    ;(async () => {
      try {
        const url = new URL(src, window.location.origin)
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
      } catch { /* noop */ }
    })()
    return () => { cancelled = true }
  }, [track?.id, setDuration])

  return null
}
