import { useCallback, useEffect, useReducer } from 'react'
import { Bookmark, Sparkles } from 'lucide-react'
import { cn } from '@/src/lib/utils'

interface SelectionInfo {
  text: string
  rect: { top: number; left: number; width: number; height: number } | null
  context: string | null
}

interface PopoverState {
  info: SelectionInfo | null
}

type Action =
  | { type: 'set'; info: SelectionInfo | null }

function _reduce(state: PopoverState, action: Action): PopoverState {
  if (action.type === 'set') return { info: action.info }
  return state
}

const _POPOVER_W = 320
const _MIN_SEL = 3

function _selectionContext(sel: Selection): string | null {
  const node = sel.anchorNode
  if (!node) return null
  let el: Node | null = node
  while (el && el.nodeType !== Node.ELEMENT_NODE) el = el.parentNode
  if (!el) return null
  // Walk up to a block-level container (heading, p, li) for context.
  const target = (el as Element).closest?.('p, li, blockquote, h1, h2, h3, h4') as HTMLElement | null
  if (!target) return null
  const text = target.innerText.trim()
  return text.length > 0 ? text.slice(0, 2000) : null
}

interface SelectionPopoverProps {
  containerRef: React.RefObject<HTMLElement | null>
  onSaveNote: (text: string, context: string | null) => void
  onAskAI: (text: string, context: string | null) => void
}

export default function SelectionPopover({
  containerRef, onSaveNote, onAskAI,
}: SelectionPopoverProps) {
  const [state, dispatch] = useReducer(_reduce, { info: null })

  const close = useCallback(() => dispatch({ type: 'set', info: null }), [])

  const handleSelection = useCallback(() => {
    const container = containerRef.current
    if (!container) return close()
    const sel = window.getSelection()
    if (!sel || sel.isCollapsed) return close()
    const text = sel.toString().trim()
    if (text.length < _MIN_SEL) return close()
    const anchor = sel.anchorNode
    if (!anchor || !container.contains(anchor)) return close()
    const range = sel.getRangeAt(0)
    const r = range.getBoundingClientRect()
    if (r.width === 0 && r.height === 0) return close()
    dispatch({
      type: 'set',
      info: {
        text,
        context: _selectionContext(sel),
        rect: { top: r.top, left: r.left, width: r.width, height: r.height },
      },
    })
  }, [containerRef, close])

  useEffect(() => {
    const onUp = () => window.setTimeout(handleSelection, 0)
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') close() }
    const onScroll = () => close()
    document.addEventListener('mouseup', onUp)
    document.addEventListener('keyup', handleSelection)
    document.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      document.removeEventListener('mouseup', onUp)
      document.removeEventListener('keyup', handleSelection)
      document.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [handleSelection, close])

  const info = state.info
  if (!info || !info.rect) return null

  const top = info.rect.top + info.rect.height + 8 + window.scrollY
  const leftRaw = info.rect.left + info.rect.width / 2 - _POPOVER_W / 2
  const left = Math.max(8, Math.min(leftRaw, window.innerWidth - _POPOVER_W - 8))

  return (
    <div
      role="menu"
      style={{
        position: 'absolute',
        top, left,
        width: _POPOVER_W,
        zIndex: 50,
      }}
      className={cn(
        'rounded-lg shadow-2xl border border-border',
        'bg-popover text-popover-foreground py-1',
        'animate-in fade-in-0 zoom-in-95',
      )}
      onMouseDown={(e) => e.preventDefault()}
    >
      <button
        className="w-full flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-accent"
        onClick={() => {
          onSaveNote(info.text, info.context)
          close()
          window.getSelection()?.removeAllRanges()
        }}
      >
        <Bookmark className="w-4 h-4 text-muted-foreground" />
        <span>Сохранить в заметки</span>
      </button>
      <button
        className="w-full flex items-center gap-3 px-4 py-2.5 text-sm hover:bg-accent"
        onClick={() => {
          onAskAI(info.text, info.context)
          close()
        }}
      >
        <Sparkles className="w-4 h-4 text-muted-foreground" />
        <span>Уточнить у нейросети</span>
      </button>
    </div>
  )
}
