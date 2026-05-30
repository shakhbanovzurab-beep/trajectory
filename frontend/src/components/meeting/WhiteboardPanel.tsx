import {
  useEffect, useRef, useCallback, useImperativeHandle, useReducer, useState,
} from 'react'
import ReactMarkdown from 'react-markdown'
import remarkMath from 'remark-math'
import remarkGfm from 'remark-gfm'
import rehypeKatex from 'rehype-katex'
import rehypeHighlight from 'rehype-highlight'
import 'katex/dist/katex.min.css'
import {
  X, Trash2, Undo2, Eraser, Pencil, Maximize2, Minimize2,
  MonitorUp, MonitorOff, Type,
} from 'lucide-react'
import { cn } from '@/src/lib/utils'

/* ── Public types (re-exported for MeetingRoom) ────────────── */

export interface WbStroke {
  id: string
  color: string
  width: number
  points: [number, number][]
  erase: boolean
}

export interface TextCard {
  id: string
  xPct: number   // 0–1 relative to canvas width
  yPct: number   // 0–1 relative to canvas height
  content: string
}

export type WbMessage =
  | { type: 'wb_stroke'; stroke: WbStroke }
  | { type: 'wb_full'; strokes: WbStroke[]; cards: TextCard[] }
  | { type: 'wb_clear' }
  | { type: 'wb_text_add'; card: TextCard }
  | { type: 'wb_text_update'; card: TextCard }
  | { type: 'wb_text_remove'; id: string }

export interface WhiteboardPanelHandle {
  receiveMessage: (msg: WbMessage) => void
  getStrokes: () => WbStroke[]
  getCards: () => TextCard[]
}

/* ── Internal types ────────────────────────────────────────── */

type Tool = 'pen' | 'eraser' | 'text'

interface State {
  tool: Tool
  color: string
  strokeWidth: number
  fullscreen: boolean
  sharingBoard: boolean
  cards: TextCard[]
  editingId: string | null
  draftCard: TextCard | null   // card being placed but not yet confirmed
}

type Action =
  | { type: 'SET_TOOL'; tool: Tool }
  | { type: 'SET_COLOR'; color: string }
  | { type: 'SET_WIDTH'; width: number }
  | { type: 'TOGGLE_FULLSCREEN' }
  | { type: 'SET_SHARING'; sharing: boolean }
  | { type: 'SET_CARDS'; cards: TextCard[] }
  | { type: 'ADD_CARD'; card: TextCard }
  | { type: 'UPDATE_CARD'; card: TextCard }
  | { type: 'REMOVE_CARD'; id: string }
  | { type: 'SET_EDITING'; id: string | null }
  | { type: 'SET_DRAFT'; draft: TextCard | null }

const INIT: State = {
  tool: 'pen', color: '#ffffff', strokeWidth: 5,
  fullscreen: false, sharingBoard: false,
  cards: [], editingId: null, draftCard: null,
}

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'SET_TOOL': return { ...s, tool: a.tool }
    case 'SET_COLOR': return { ...s, color: a.color, tool: 'pen' }
    case 'SET_WIDTH': return { ...s, strokeWidth: a.width }
    case 'TOGGLE_FULLSCREEN': return { ...s, fullscreen: !s.fullscreen }
    case 'SET_SHARING': return { ...s, sharingBoard: a.sharing }
    case 'SET_CARDS': return { ...s, cards: a.cards }
    case 'ADD_CARD': return { ...s, cards: [...s.cards, a.card], draftCard: null, editingId: a.card.id }
    case 'UPDATE_CARD': return { ...s, cards: s.cards.map(c => c.id === a.card.id ? a.card : c) }
    case 'REMOVE_CARD': return { ...s, cards: s.cards.filter(c => c.id !== a.id), editingId: null }
    case 'SET_EDITING': return { ...s, editingId: a.id }
    case 'SET_DRAFT': return { ...s, draftCard: a.draft }
    default: return s
  }
}

/* ── Constants ─────────────────────────────────────────────── */

const COLORS = [
  '#ffffff', '#f8fafc', '#ef4444', '#f97316',
  '#eab308', '#22c55e', '#3b82f6', '#a855f7',
]
const WIDTHS: [number, number][] = [[2, 2], [5, 5], [14, 14]]

/* ── Canvas helpers ────────────────────────────────────────── */

function getEventPos(
  e: React.MouseEvent | React.TouchEvent,
  canvas: HTMLCanvasElement,
): [number, number] {
  const rect = canvas.getBoundingClientRect()
  if ('touches' in e) {
    const t = (e as React.TouchEvent).touches[0]
    return [t.clientX - rect.left, t.clientY - rect.top]
  }
  const me = e as React.MouseEvent
  return [me.clientX - rect.left, me.clientY - rect.top]
}

function drawStroke(ctx: CanvasRenderingContext2D, stroke: WbStroke) {
  const { points, color, width, erase } = stroke
  if (points.length === 0) return
  ctx.save()
  ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over'
  ctx.strokeStyle = erase ? 'rgba(0,0,0,1)' : color
  ctx.fillStyle = erase ? 'rgba(0,0,0,1)' : color
  ctx.lineWidth = width
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'
  if (points.length === 1) {
    ctx.beginPath()
    ctx.arc(points[0][0], points[0][1], width / 2, 0, Math.PI * 2)
    ctx.fill()
  } else {
    ctx.beginPath()
    ctx.moveTo(points[0][0], points[0][1])
    for (let i = 1; i < points.length; i++) ctx.lineTo(points[i][0], points[i][1])
    ctx.stroke()
  }
  ctx.restore()
}

function redrawCanvas(canvas: HTMLCanvasElement, strokes: WbStroke[]) {
  const ctx = canvas.getContext('2d')
  if (!ctx) return
  ctx.clearRect(0, 0, canvas.width, canvas.height)
  for (const s of strokes) drawStroke(ctx, s)
}

/* ── ColorWidthSelector ────────────────────────────────────── */

interface ColorWidthSelectorProps {
  s: State
  dispatch: React.Dispatch<Action>
}

function colorSwatch(c: string): string {
  if (c === '#ffffff') return '#e2e8f0'
  if (c === '#f8fafc') return '#cbd5e1'
  return c
}

function ColorWidthSelector({ s, dispatch }: ColorWidthSelectorProps) {
  const [open, setOpen] = useState(false)
  const dotSize = Math.min(20, Math.max(8, s.strokeWidth + 4))

  return (
    <div className="relative">
      <button type="button"
        aria-label="Цвет и толщина"
        onClick={() => setOpen(o => !o)}
        className={cn(
          'flex items-center justify-center size-8 rounded transition-colors',
          open ? 'bg-white/20' : 'hover:bg-white/10',
        )}
        title="Цвет и толщина"
      >
        <span
          className="rounded-full block"
          style={{ width: dotSize, height: dotSize, background: colorSwatch(s.color) }}
        />
      </button>

      {open && (
        <>
          <div
            className="fixed inset-0 z-40"
            role="button"
            tabIndex={-1}
            aria-label="Закрыть"
            onClick={() => setOpen(false)}
            onKeyDown={e => { if (e.key === 'Escape') setOpen(false) }}
          />
          <div className="absolute top-full left-0 mt-1.5 z-50 bg-[#1a2035] rounded-xl border border-white/10 shadow-2xl p-3 flex flex-col gap-2.5 min-w-[188px]">
            {/* Color swatches */}
            <div className="flex gap-1.5 flex-wrap">
              {COLORS.map(c => (
                <button type="button"
                  key={c}
                  aria-label={`Цвет ${c}`}
                  title={c}
                  onClick={() => dispatch({ type: 'SET_COLOR', color: c })}
                  className={cn(
                    'rounded-full border-2 transition-all',
                    s.color === c ? 'border-white scale-110 shadow-md' : 'border-transparent hover:scale-110',
                  )}
                  style={{ width: 22, height: 22, background: colorSwatch(c) }}
                />
              ))}
            </div>

            <div className="h-px bg-white/10" />

            {/* Stroke width previews in selected color */}
            <div className="flex items-center gap-1">
              {WIDTHS.map(([w]) => (
                <button type="button"
                  key={w}
                  aria-label={`Толщина ${w}`}
                  onClick={() => {
                    dispatch({ type: 'SET_WIDTH', width: w })
                    dispatch({ type: 'SET_TOOL', tool: 'pen' })
                    setOpen(false)
                  }}
                  className={cn(
                    'flex-1 rounded py-1 transition-colors',
                    s.strokeWidth === w && s.tool === 'pen' ? 'bg-white/20' : 'hover:bg-white/10',
                  )}
                  title={`${w}px`}
                >
                  <svg width="48" height="24" viewBox="0 0 48 24" xmlns="http://www.w3.org/2000/svg">
                    <line
                      x1="6" y1="12" x2="42" y2="12"
                      strokeWidth={w}
                      strokeLinecap="round"
                      stroke={colorSwatch(s.color)}
                    />
                  </svg>
                </button>
              ))}
            </div>
          </div>
        </>
      )}
    </div>
  )
}

/* ── TextCardView ──────────────────────────────────────────── */

interface TextCardViewProps {
  card: TextCard
  isEditing: boolean
  onEdit: () => void
  onUpdate: (content: string) => void
  onConfirm: () => void
  onRemove: () => void
}

function TextCardView({ card, isEditing, onEdit, onUpdate, onConfirm, onRemove }: TextCardViewProps) {
  const textareaRefCb = useCallback((el: HTMLTextAreaElement | null) => {
    if (el && isEditing) el.focus()
  }, [isEditing])

  return (
    <div
      className="absolute group"
      style={{ left: `${card.xPct * 100}%`, top: `${card.yPct * 100}%`, maxWidth: 320, minWidth: 140 }}
    >
      <div className={cn(
        'rounded-lg border shadow-xl',
        isEditing
          ? 'bg-zinc-800 border-blue-500/60'
          : 'bg-zinc-800/90 border-white/10 cursor-pointer hover:border-white/30',
      )}>
        {isEditing ? (
          <div className="flex flex-col gap-1 p-1.5">
            <textarea aria-label="Содержимое заметки"
              ref={textareaRefCb}
              className="bg-zinc-900 text-white text-sm rounded p-2 w-64 min-h-[80px] resize-y font-mono outline-none border border-zinc-600 focus:border-blue-500"
              value={card.content}
              onChange={e => onUpdate(e.target.value)}
              placeholder={'Markdown + LaTeX:\n**жирный**, `код`, $E=mc^2$\n\n```python\nprint("hello")\n```'}
              onKeyDown={e => { if (e.key === 'Escape') onConfirm() }}
            />
            {card.content.trim() && (
              <div className="bg-zinc-900/80 rounded p-2 text-xs text-white border border-zinc-700 max-h-40 overflow-auto wb-text-preview">
                <MarkdownRender content={card.content} />
              </div>
            )}
            <div className="flex justify-end gap-1 mt-0.5">
              <button type="button"
                onClick={onRemove}
                className="text-[11px] px-2 py-0.5 rounded text-red-400 hover:bg-red-500/10"
              >
                Удалить
              </button>
              <button type="button"
                onClick={onConfirm}
                className="text-[11px] px-2 py-0.5 rounded bg-blue-600 hover:bg-blue-500 text-white"
              >
                Готово
              </button>
            </div>
          </div>
        ) : (
          <div className="relative px-3 py-2 text-sm text-white" onDoubleClick={onEdit}>
            <MarkdownRender content={card.content || '_пусто_'} />
            <button type="button"
              onClick={onRemove}
              className="absolute -top-2 -right-2 opacity-0 group-hover:opacity-100 bg-red-500 text-white rounded-full size-4 flex items-center justify-center text-[10px] transition-opacity"
            >
              ×
            </button>
          </div>
        )}
      </div>
    </div>
  )
}

/* ── MarkdownRender (isolated to prevent re-renders) ────────── */

function MarkdownRender({ content }: { content: string }) {
  return (
    <ReactMarkdown
      remarkPlugins={[remarkMath, remarkGfm]}
      rehypePlugins={[rehypeKatex, rehypeHighlight]}
      className="wb-md"
    >
      {content}
    </ReactMarkdown>
  )
}

/* ── Main WhiteboardPanel ──────────────────────────────────── */

interface Props {
  onClose: () => void
  onBroadcast: (msg: WbMessage) => void
  onShareBoard: (stream: MediaStream | null) => void
  isMobile: boolean
}

function WhiteboardPanel({ onClose, onBroadcast, onShareBoard, isMobile, ref }: Props & { ref?: React.Ref<WhiteboardPanelHandle> }) {
    const [s, dispatch] = useReducer(reducer, INIT)
    const canvasRef = useRef<HTMLCanvasElement>(null)
    const strokesRef = useRef<WbStroke[]>([])
    const cardsRef = useRef<TextCard[]>([])
    const currentStrokeRef = useRef<WbStroke | null>(null)
    const isDrawingRef = useRef(false)
    const boardStreamRef = useRef<MediaStream | null>(null)

    /* ── Sync cardsRef with state ──────────────────────── */

    useEffect(() => { cardsRef.current = s.cards }, [s.cards])

    /* ── Resize canvas ─────────────────────────────────── */

    const syncCanvasSize = useCallback(() => {
      const canvas = canvasRef.current
      if (!canvas) return
      const rect = canvas.getBoundingClientRect()
      const w = Math.round(rect.width)
      const h = Math.round(rect.height)
      if (canvas.width === w && canvas.height === h) return
      const tmp = document.createElement('canvas')
      tmp.width = canvas.width; tmp.height = canvas.height
      tmp.getContext('2d')?.drawImage(canvas, 0, 0)
      canvas.width = w; canvas.height = h
      canvas.getContext('2d')?.drawImage(tmp, 0, 0, w, h)
      redrawCanvas(canvas, strokesRef.current)
    }, [])

    useEffect(() => {
      const canvas = canvasRef.current
      if (!canvas) return
      syncCanvasSize()
      const ro = new ResizeObserver(syncCanvasSize)
      ro.observe(canvas)
      return () => ro.disconnect()
    }, [syncCanvasSize])

    /* ── Exposed handle ────────────────────────────────── */

    useImperativeHandle(ref, () => ({
      receiveMessage(msg: WbMessage) {
        const canvas = canvasRef.current
        if (!canvas) return
        const ctx = canvas.getContext('2d')
        if (msg.type === 'wb_stroke') {
          strokesRef.current.push(msg.stroke)
          if (ctx) drawStroke(ctx, msg.stroke)
        } else if (msg.type === 'wb_full') {
          strokesRef.current = msg.strokes
          redrawCanvas(canvas, msg.strokes)
          dispatch({ type: 'SET_CARDS', cards: msg.cards })
        } else if (msg.type === 'wb_clear') {
          strokesRef.current = []
          ctx?.clearRect(0, 0, canvas.width, canvas.height)
          dispatch({ type: 'SET_CARDS', cards: [] })
        } else if (msg.type === 'wb_text_add') {
          dispatch({ type: 'ADD_CARD', card: msg.card })
        } else if (msg.type === 'wb_text_update') {
          dispatch({ type: 'UPDATE_CARD', card: msg.card })
        } else if (msg.type === 'wb_text_remove') {
          dispatch({ type: 'REMOVE_CARD', id: msg.id })
        }
      },
      getStrokes: () => strokesRef.current,
      getCards: () => cardsRef.current,
    }))

    /* ── Drawing ───────────────────────────────────────── */

    const onPointerStart = useCallback((e: React.MouseEvent | React.TouchEvent) => {
      const canvas = canvasRef.current
      if (!canvas || s.tool === 'text') return
      e.preventDefault()
      const pos = getEventPos(e, canvas)
      currentStrokeRef.current = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
        color: s.color,
        width: s.strokeWidth,
        points: [pos],
        erase: s.tool === 'eraser',
      }
      isDrawingRef.current = true
    }, [s.tool, s.color, s.strokeWidth])

    const onPointerMove = useCallback((e: React.MouseEvent | React.TouchEvent) => {
      if (!isDrawingRef.current || !currentStrokeRef.current) return
      const canvas = canvasRef.current
      if (!canvas) return
      e.preventDefault()
      const pos = getEventPos(e, canvas)
      currentStrokeRef.current.points.push(pos)
      const ctx = canvas.getContext('2d')!
      const pts = currentStrokeRef.current.points
      const n = pts.length
      if (n >= 2) {
        ctx.save()
        const erase = currentStrokeRef.current.erase
        ctx.globalCompositeOperation = erase ? 'destination-out' : 'source-over'
        ctx.strokeStyle = erase ? 'rgba(0,0,0,1)' : s.color
        ctx.lineWidth = s.strokeWidth
        ctx.lineCap = 'round'; ctx.lineJoin = 'round'
        ctx.beginPath()
        ctx.moveTo(pts[n - 2][0], pts[n - 2][1])
        ctx.lineTo(pts[n - 1][0], pts[n - 1][1])
        ctx.stroke()
        ctx.restore()
      }
    }, [s.color, s.strokeWidth])

    const onPointerEnd = useCallback(() => {
      if (!isDrawingRef.current || !currentStrokeRef.current) return
      isDrawingRef.current = false
      const stroke = currentStrokeRef.current
      currentStrokeRef.current = null
      strokesRef.current.push(stroke)
      onBroadcast({ type: 'wb_stroke', stroke })
    }, [onBroadcast])

    /* ── Text tool canvas click ─────────────────────────── */

    const onCanvasClick = useCallback((e: React.MouseEvent) => {
      if (s.tool !== 'text') return
      const canvas = canvasRef.current
      if (!canvas) return
      const rect = canvas.getBoundingClientRect()
      const xPct = (e.clientX - rect.left) / rect.width
      const yPct = (e.clientY - rect.top) / rect.height
      const card: TextCard = {
        id: `card-${Date.now()}-${Math.random().toString(36).slice(2)}`,
        xPct, yPct, content: '',
      }
      dispatch({ type: 'ADD_CARD', card })
      onBroadcast({ type: 'wb_text_add', card })
    }, [s.tool, onBroadcast])

    /* ── Text card handlers ─────────────────────────────── */

    const updateCard = useCallback((card: TextCard) => {
      dispatch({ type: 'UPDATE_CARD', card })
      onBroadcast({ type: 'wb_text_update', card })
    }, [onBroadcast])

    const removeCard = useCallback((id: string) => {
      dispatch({ type: 'REMOVE_CARD', id })
      onBroadcast({ type: 'wb_text_remove', id })
    }, [onBroadcast])

    /* ── Actions ────────────────────────────────────────── */

    const handleUndo = useCallback(() => {
      if (!strokesRef.current.length) return
      strokesRef.current = strokesRef.current.slice(0, -1)
      const canvas = canvasRef.current
      if (canvas) redrawCanvas(canvas, strokesRef.current)
      onBroadcast({ type: 'wb_full', strokes: strokesRef.current, cards: cardsRef.current })
    }, [onBroadcast])

    const handleClear = useCallback(() => {
      strokesRef.current = []
      const canvas = canvasRef.current
      if (canvas) canvas.getContext('2d')?.clearRect(0, 0, canvas.width, canvas.height)
      dispatch({ type: 'SET_CARDS', cards: [] })
      onBroadcast({ type: 'wb_clear' })
    }, [onBroadcast])

    const handleShareBoard = useCallback(() => {
      const canvas = canvasRef.current
      if (!canvas) return
      if (s.sharingBoard) {
        boardStreamRef.current?.getTracks().forEach(t => t.stop())
        boardStreamRef.current = null
        onShareBoard(null)
        dispatch({ type: 'SET_SHARING', sharing: false })
      } else {
        const stream = canvas.captureStream(15)
        boardStreamRef.current = stream
        onShareBoard(stream)
        dispatch({ type: 'SET_SHARING', sharing: true })
      }
    }, [s.sharingBoard, onShareBoard])

    /* ── Cursor ─────────────────────────────────────────── */

    const cursor = s.tool === 'text' ? 'text' : s.tool === 'eraser' ? 'cell' : 'crosshair'

    /* ── Render ─────────────────────────────────────────── */

    return (
      <div className={cn(
        'flex flex-col bg-[#1a1f2e]',
        s.fullscreen
          ? 'fixed inset-0 z-[110]'
          : isMobile
            ? 'fixed inset-0 z-40 w-full'
            : 'w-[540px] my-2 mr-2 rounded-2xl ring-1 ring-white/[0.08] shadow-2xl shadow-black/40 overflow-hidden shrink-0 animate-in slide-in-from-right duration-200',
      )}>
        <WbToolbar
          s={s}
          dispatch={dispatch}
          onUndo={handleUndo}
          onClear={handleClear}
          onShare={handleShareBoard}
          onClose={onClose}
        />

        {/* Drawing area */}
        <div className="flex-1 relative overflow-hidden" style={{ minHeight: 0 }}>
          {/* Miro-style dot grid background */}
          <div
            className="absolute inset-0"
            style={{
              backgroundColor: '#1e2533',
              backgroundImage: 'radial-gradient(circle, #3d4f6a 1px, transparent 1px)',
              backgroundSize: '28px 28px',
            }}
          />

          {/* Canvas */}
          <canvas
            ref={canvasRef}
            className="absolute inset-0 size-full touch-none"
            style={{ cursor }}
            onClick={onCanvasClick}
            onMouseDown={onPointerStart}
            onMouseMove={onPointerMove}
            onMouseUp={onPointerEnd}
            onMouseLeave={onPointerEnd}
            onTouchStart={onPointerStart}
            onTouchMove={onPointerMove}
            onTouchEnd={onPointerEnd}
          />

          {/* Text cards overlay */}
          <div className="absolute inset-0 pointer-events-none">
            {s.cards.map(card => (
              <div key={card.id} className="pointer-events-auto">
                <TextCardView
                  card={card}
                  isEditing={s.editingId === card.id}
                  onEdit={() => dispatch({ type: 'SET_EDITING', id: card.id })}
                  onUpdate={content => updateCard({ ...card, content })}
                  onConfirm={() => dispatch({ type: 'SET_EDITING', id: null })}
                  onRemove={() => removeCard(card.id)}
                />
              </div>
            ))}
          </div>
      </div>
    </div>
  )
}

WhiteboardPanel.displayName = 'WhiteboardPanel'
export default WhiteboardPanel

/* ── Toolbar (extracted to keep main component short) ──────── */

interface ToolbarProps {
  s: State
  dispatch: React.Dispatch<Action>
  onUndo: () => void
  onClear: () => void
  onShare: () => void
  onClose: () => void
}

function WbToolbar({ s, dispatch, onUndo, onClear, onShare, onClose }: ToolbarProps) {
  return (
    <div className="flex items-center gap-1.5 px-2.5 py-2 border-b border-white/[0.06] shrink-0 flex-wrap bg-[#141824]">
      {/* Color + stroke width selector */}
      <ColorWidthSelector s={s} dispatch={dispatch} />

      <div className="w-px h-4 bg-white/10 mx-0.5" />

      {/* Tools */}
      <ToolBtn
        active={s.tool === 'pen'}
        onClick={() => dispatch({ type: 'SET_TOOL', tool: 'pen' })}
        title="Карандаш"
        icon={<Pencil className="size-3.5" />}
      />
      <ToolBtn
        active={s.tool === 'eraser'}
        onClick={() => dispatch({ type: 'SET_TOOL', tool: 'eraser' })}
        title="Ластик"
        icon={<Eraser className="size-3.5" />}
      />
      <ToolBtn
        active={s.tool === 'text'}
        onClick={() => dispatch({ type: 'SET_TOOL', tool: 'text' })}
        title="Текст / Markdown"
        icon={<Type className="size-3.5" />}
      />

      <div className="w-px h-4 bg-white/10 mx-0.5" />

      {/* Actions */}
      <ToolBtn onClick={onUndo} title="Отменить" icon={<Undo2 className="size-3.5" />} />
      <ToolBtn
        onClick={onClear}
        title="Очистить"
        className="hover:text-red-400"
        icon={<Trash2 className="size-3.5" />}
      />

      <div className="w-px h-4 bg-white/10 mx-0.5" />

      {/* Share board */}
      <ToolBtn
        active={s.sharingBoard}
        accent={s.sharingBoard}
        onClick={onShare}
        title={s.sharingBoard ? 'Остановить демонстрацию' : 'Демонстрация доски'}
        icon={s.sharingBoard
          ? <MonitorOff className="size-3.5" />
          : <MonitorUp className="size-3.5" />}
      />

      {/* Fullscreen */}
      <ToolBtn
        active={s.fullscreen}
        onClick={() => dispatch({ type: 'TOGGLE_FULLSCREEN' })}
        title={s.fullscreen ? 'Свернуть' : 'Развернуть'}
        icon={s.fullscreen
          ? <Minimize2 className="size-3.5" />
          : <Maximize2 className="size-3.5" />}
      />

      {/* Close */}
      <button type="button"
        onClick={onClose}
        className="ml-auto p-1 rounded text-white/30 hover:text-white/70 transition-colors"
        title="Закрыть"
      >
        <X className="size-4" />
      </button>
    </div>
  )
}

/* ── ToolBtn ────────────────────────────────────────────────── */

interface ToolBtnProps {
  icon: React.ReactNode
  onClick: () => void
  title?: string
  active?: boolean
  accent?: boolean
  className?: string
}

function ToolBtn({ icon, onClick, title, active, accent, className }: ToolBtnProps) {
  return (
    <button type="button"
      onClick={onClick}
      title={title}
      className={cn(
        'p-1.5 rounded transition-colors',
        active && accent ? 'bg-blue-500/30 text-blue-400' : '',
        active && !accent ? 'bg-white/20 text-white' : '',
        !active ? 'text-white/40 hover:text-white/70 hover:bg-white/10' : '',
        className,
      )}
    >
      {icon}
    </button>
  )
}
