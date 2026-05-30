import { useState, useEffect } from 'react'
import { Users, Maximize, Minimize, PictureInPicture2 } from 'lucide-react'
import { cn } from '@/src/lib/utils'

type VideoRefCallback = (el: HTMLVideoElement | null) => void

interface Props {
  localVideoRef: VideoRefCallback
  remoteVideoRef: VideoRefCallback
  isHost: boolean
  videoOn: boolean
  viewerCount: number
  startedAt: string | null
  fullscreen: boolean
  onToggleFullscreen: () => void
  reactions: { id: string; emoji: string }[]
  ru: boolean
}

function useElapsedTime(startedAt: string | null) {
  const [elapsed, setElapsed] = useState('')
  useEffect(() => {
    if (!startedAt) return
    const start = new Date(startedAt).getTime()
    const tick = () => {
      const diff = Math.floor((Date.now() - start) / 1000)
      const h = Math.floor(diff / 3600)
      const m = Math.floor((diff % 3600) / 60)
      const s = diff % 60
      setElapsed(h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}` : `${m}:${String(s).padStart(2, '0')}`)
    }
    tick()
    const id = setInterval(tick, 1000)
    return () => clearInterval(id)
  }, [startedAt])
  return elapsed
}

// Stable pseudo-random horizontal offset (0–60px) derived from the reaction id,
// so the position doesn't jitter on re-render (and stays SSR-safe).
function reactionOffset(id: string | number): number {
  const s = String(id)
  let h = 0
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) % 61
  return h
}

// PiP removed here since we now use ref callbacks — left button non-functional fallback
async function handlePiP() {
  // Find the visible video element
  const el = document.querySelector<HTMLVideoElement>('video[data-livestream="1"]')
  if (el && document.pictureInPictureEnabled) {
    try { await el.requestPictureInPicture() } catch { /* ignore */ }
  }
}

export default function LiveStreamPlayer({
  localVideoRef, remoteVideoRef, isHost, videoOn,
  viewerCount, startedAt, fullscreen, onToggleFullscreen,
  reactions, ru,
}: Props) {
  const elapsed = useElapsedTime(startedAt)

  return (
    <div className={cn(
      "rounded-xl bg-black/90 relative overflow-hidden flex items-center justify-center",
      fullscreen ? "flex-1 min-h-0 w-full" : "aspect-video w-full",
    )}>
      {/* Host's own video or remote host video */}
      {isHost ? (
        videoOn ? (
          <video aria-label="Видео" ref={localVideoRef} data-livestream="1" autoPlay muted playsInline className="size-full object-cover" ><track kind="captions" /></video>
        ) : (
          <AudioOnlyIndicator ru={ru} />
        )
      ) : (
        <video aria-label="Видео" ref={remoteVideoRef} data-livestream="1" autoPlay playsInline className="size-full object-cover" ><track kind="captions" /></video>
      )}

      {/* Overlays */}
      <div className="absolute top-3 left-3 flex items-center gap-2">
        <div className="flex items-center gap-1.5 px-2 py-1 rounded-full bg-red-500/90 text-white text-xs font-bold">
          <div className="size-2 rounded-full bg-white animate-pulse" />
          LIVE
        </div>
        <div className="flex items-center gap-1 px-2 py-1 rounded-full bg-black/50 text-white text-xs">
          <Users className="size-3" /> {viewerCount}
        </div>
        {elapsed && (
          <div className="px-2 py-1 rounded-full bg-black/50 text-white text-xs font-mono">
            {elapsed}
          </div>
        )}
      </div>

      <div className="absolute top-3 right-3 flex items-center gap-1">
        {document.pictureInPictureEnabled && (
          <button type="button" onClick={handlePiP} className="size-7 flex items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70">
            <PictureInPicture2 className="size-3.5" />
          </button>
        )}
        <button type="button" onClick={onToggleFullscreen} className="size-7 flex items-center justify-center rounded-full bg-black/50 text-white hover:bg-black/70">
          {fullscreen ? <Minimize className="size-3.5" /> : <Maximize className="size-3.5" />}
        </button>
      </div>

      {/* Floating reactions */}
      <div className="absolute bottom-0 right-4 pointer-events-none">
        {reactions.map(r => (
          <span
            key={r.id}
            className="absolute bottom-0 text-2xl animate-float-up"
            style={{ right: `${reactionOffset(r.id)}px` }}
          >
            {r.emoji}
          </span>
        ))}
      </div>
    </div>
  )
}

function AudioOnlyIndicator({ ru }: { ru: boolean }) {
  return (
    <div className="flex flex-col items-center gap-3">
      <div className="equalizer-icon-lg">
        <span /><span /><span /><span /><span />
      </div>
      <span className="text-white/60 text-sm">
        {ru ? 'Аудио-эфир' : 'Audio stream'}
      </span>
    </div>
  )
}
