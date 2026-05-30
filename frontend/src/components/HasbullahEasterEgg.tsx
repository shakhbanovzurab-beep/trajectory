import { useEffect, useRef, useState } from 'react'

// Пасхалка: когда пользователь выделяет текст и упорно жмёт Ctrl/⌘+C
// (второй раз подряд за короткое время — «не копируется!»), всплывает
// видео с Хасбуллой и само исчезает.

const RETRY_WINDOW_MS = 6000
const FALLBACK_HIDE_MS = 9000
const VIDEO_SRC = '/easter-egg/hasbullah.mp4'

function hasSelection(): boolean {
  return !!window.getSelection()?.toString().trim()
}

export default function HasbullahEasterEgg() {
  const [show, setShow] = useState(false)
  const lastAttempt = useRef(0)
  const videoRef = useRef<HTMLVideoElement>(null)

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!((e.ctrlKey || e.metaKey) && e.code === 'KeyC')) return
      if (!hasSelection()) return
      const now = Date.now()
      if (now - lastAttempt.current < RETRY_WINDOW_MS) {
        lastAttempt.current = 0
        setShow(true)
      } else {
        lastAttempt.current = now
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  useEffect(() => {
    if (!show) return
    const video = videoRef.current
    if (video) {
      // Пасхалка запускается из жеста пользователя (Ctrl/⌘+C),
      // поэтому звук разрешён — намеренно не глушим.
      video.muted = false
      video.volume = 1
      video.play().catch(() => {})
    }
    const t = setTimeout(() => setShow(false), FALLBACK_HIDE_MS)
    return () => clearTimeout(t)
  }, [show])

  if (!show) return null

  return (
    <div
      role="button"
      tabIndex={0}
      aria-label="Закрыть"
      autoFocus
      className="fixed inset-0 z-[9999] flex items-center justify-center bg-black/75 backdrop-blur-sm animate-in fade-in duration-200"
      onClick={() => setShow(false)}
      onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ' || e.key === 'Escape') setShow(false) }}
    >
      <video aria-label="Видео"
        ref={videoRef}
        src={VIDEO_SRC}
        autoPlay
        playsInline
        onEnded={() => setShow(false)}
        className="max-h-[80vh] max-w-[90vw] rounded-2xl shadow-2xl animate-in zoom-in-95 duration-300"
      ><track kind="captions" /></video>
    </div>
  )
}
