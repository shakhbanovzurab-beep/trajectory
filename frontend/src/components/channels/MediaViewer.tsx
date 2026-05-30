import { useState, useEffect, useCallback, useEffectEvent } from 'react'
import { X, Download, ZoomIn, ZoomOut, RotateCw, ChevronLeft, ChevronRight, Play } from 'lucide-react'
import { cn } from '@/src/lib/utils'

interface MediaItem {
  url: string
  type: 'image' | 'video'
  name?: string
}

interface Props {
  items: MediaItem[]
  startIndex?: number
  onClose: () => void
}

export default function MediaViewer({ items, startIndex = 0, onClose }: Props) {
  const [state, setState] = useState({
    index: startIndex,
    zoom: 1,
    rotation: 0,
  })
  const { index, zoom, rotation } = state
  const current = items[index]

  const goNext = useCallback(() => {
    if (items.length > 1) setState(s => ({ ...s, index: (s.index + 1) % items.length, zoom: 1, rotation: 0 }))
  }, [items.length])

  const goPrev = useCallback(() => {
    if (items.length > 1) setState(s => ({ ...s, index: (s.index - 1 + items.length) % items.length, zoom: 1, rotation: 0 }))
  }, [items.length])

  const onKey = useEffectEvent((e: KeyboardEvent) => {
    if (e.key === 'Escape') onClose()
    if (e.key === 'ArrowRight') goNext()
    if (e.key === 'ArrowLeft') goPrev()
  })
  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => onKey(e)
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [])

  const handleWheel = (e: React.WheelEvent) => {
    e.preventDefault()
    setState(s => ({ ...s, zoom: Math.max(0.5, Math.min(5, s.zoom + (e.deltaY > 0 ? -0.2 : 0.2))) }))
  }

  const handleDownload = () => {
    const a = document.createElement('a')
    a.href = current.url
    a.download = current.name || 'download'
    a.click()
  }

  return (
    <div className="fixed inset-0 z-[100] bg-black/95 flex flex-col">
      {/* Top bar */}
      <div className="flex items-center justify-between px-4 py-3 shrink-0">
        <div className="flex items-center gap-2 text-white/70 text-sm">
          {items.length > 1 && <span>{index + 1} / {items.length}</span>}
          {current.name && <span className="truncate max-w-[200px]">{current.name}</span>}
        </div>
        <div className="flex items-center gap-1">
          {current.type === 'image' && (
            <>
              <button type="button" onClick={() => setState(s => ({ ...s, zoom: Math.min(5, s.zoom + 0.5) }))}
                className="p-2 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors">
                <ZoomIn className="size-5" />
              </button>
              <button type="button" onClick={() => setState(s => ({ ...s, zoom: Math.max(0.5, s.zoom - 0.5) }))}
                className="p-2 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors">
                <ZoomOut className="size-5" />
              </button>
              <button type="button" onClick={() => setState(s => ({ ...s, rotation: s.rotation + 90 }))}
                className="p-2 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors">
                <RotateCw className="size-5" />
              </button>
            </>
          )}
          <button type="button" onClick={handleDownload}
            className="p-2 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors">
            <Download className="size-5" />
          </button>
          <button type="button" onClick={onClose}
            className="p-2 rounded-lg text-white/70 hover:text-white hover:bg-white/10 transition-colors">
            <X className="size-5" />
          </button>
        </div>
      </div>

      {/* Content */}
      <div className="flex-1 flex items-center justify-center relative overflow-hidden" onWheel={current.type === 'image' ? handleWheel : undefined}>
        {current.type === 'image' ? (
          <img
            src={current.url}
            alt={current.name || ''}
            className="max-w-[90vw] max-h-[80vh] object-contain transition-transform duration-200 select-none"
            style={{ transform: `scale(${zoom}) rotate(${rotation}deg)` }}
            draggable={false}
          />
        ) : (
          <video aria-label="Видео"
            src={current.url}
            controls
            autoPlay
            className="max-w-[90vw] max-h-[80vh] rounded-lg"
          >
            <track kind="captions" />
          </video>
        )}

        {/* Nav arrows */}
        {items.length > 1 && (
          <>
            <button type="button"
              onClick={goPrev}
              className="absolute left-4 top-1/2 -translate-y-1/2 size-10 rounded-full bg-black/50 flex items-center justify-center text-white/80 hover:text-white hover:bg-black/70 transition-colors"
            >
              <ChevronLeft className="size-6" />
            </button>
            <button type="button"
              onClick={goNext}
              className="absolute right-4 top-1/2 -translate-y-1/2 size-10 rounded-full bg-black/50 flex items-center justify-center text-white/80 hover:text-white hover:bg-black/70 transition-colors"
            >
              <ChevronRight className="size-6" />
            </button>
          </>
        )}
      </div>

      {/* Thumbnails */}
      {items.length > 1 && (
        <div className="flex justify-center gap-2 py-3 px-4 overflow-x-auto shrink-0">
          {items.map((item, i) => (
            <button type="button"
              key={`thumb-${item.url}`}
              onClick={() => setState(s => ({ ...s, index: i, zoom: 1, rotation: 0 }))}
              className={cn(
                "size-12 rounded-lg overflow-hidden shrink-0 border-2 transition-colors",
                i === index ? "border-primary" : "border-transparent opacity-50 hover:opacity-80"
              )}
            >
              {item.type === 'image' ? (
                <img src={item.url} alt="" className="size-full object-cover" />
              ) : (
                <div className="size-full bg-white/10 flex items-center justify-center">
                  <Play className="size-4 text-white" />
                </div>
              )}
            </button>
          ))}
        </div>
      )}
    </div>
  )
}
