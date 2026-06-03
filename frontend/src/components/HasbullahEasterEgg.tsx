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
  const dialogRef = useRef<HTMLDialogElement>(null)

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
    // showModal() promotes the dialog into the top layer — centred over
    // everything regardless of surrounding stacking contexts.
    dialogRef.current?.showModal()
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
    <dialog
      ref={dialogRef}
      onClose={() => setShow(false)}
      onCancel={() => setShow(false)}
      className="fixed inset-0 z-[9999] m-0 flex h-full max-h-none w-full max-w-none items-center justify-center border-0 bg-black/75 p-0 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <button type="button" aria-label="Закрыть" className="absolute inset-0" onClick={() => setShow(false)} />
      <video aria-label="Видео"
        ref={videoRef}
        src={VIDEO_SRC}
        autoPlay
        playsInline
        onEnded={() => setShow(false)}
        className="relative max-h-[80vh] max-w-[90vw] rounded-2xl shadow-2xl animate-in zoom-in-95 duration-300"
      ><track kind="captions" /></video>
    </dialog>
  )
}
