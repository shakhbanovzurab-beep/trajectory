import { useEffect, useRef } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useAudioPlayer } from '@/src/lib/audioPlayerStore'
import { getAudio, getCurrentSrc } from '@/src/lib/audioController'

async function probeAudioDuration(): Promise<number | null> {
  const src = getCurrentSrc()
  if (!src) return null
  const url = new URL(src, window.location.origin)
  const m = url.pathname.match(/^\/[^/]+\/(.+)$/)
  const key = m ? m[1] : null
  if (!key) return null
  const token = localStorage.getItem('auth_token')
  const apiRes = await fetch(`/api/audio/duration?key=${encodeURIComponent(key)}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  if (!apiRes.ok) return null
  const data = await apiRes.json()
  return typeof data.duration === 'number' && data.duration > 0 ? data.duration : null
}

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

  // 2) При смене трека сбрасываем WebM-hack.
  useEffect(() => { fixedRef.current = false }, [track?.id])

  // 3) Пробитем backend ffprobe для точной длительности (useQuery дедуплицирует по track.id).
  const { data: probedDuration } = useQuery({
    queryKey: ['audio-duration', track?.id],
    queryFn: () => probeAudioDuration().catch(() => null),
    enabled: !!track?.id,
    staleTime: Infinity,
    retry: false,
    refetchOnWindowFocus: false,
  })
  useEffect(() => {
    if (probedDuration && probedDuration > 0) setDuration(probedDuration)
  }, [probedDuration, setDuration])

  return null
}
