import { useState, useCallback, useRef } from 'react'

const PRESETS = ['❤️', '🔥', '👍', '👏', '😂', '💯']

interface Props {
  onReact: (emoji: string) => void
}

export default function LiveStreamReactions({ onReact }: Props) {
  const lastRef = useRef(0)

  const handleReact = useCallback((emoji: string) => {
    const now = Date.now()
    if (now - lastRef.current < 2000) return // throttle 2s
    lastRef.current = now
    onReact(emoji)
  }, [onReact])

  return (
    <div className="flex items-center justify-center gap-1 py-1">
      {PRESETS.map(emoji => (
        <button type="button"
          key={emoji}
          onClick={() => handleReact(emoji)}
          className="size-9 flex items-center justify-center rounded-full hover:bg-muted/50 transition-colors text-lg active:scale-125"
        >
          {emoji}
        </button>
      ))}
    </div>
  )
}
