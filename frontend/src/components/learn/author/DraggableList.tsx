import { useReducer } from 'react'
import { GripVertical } from 'lucide-react'
import { cn } from '@/src/lib/utils'

interface Item { id: string | number }

interface State {
  draggingId: string | number | null
  hoverId: string | number | null
  position: 'before' | 'after'
}

type Action =
  | { type: 'start'; id: string | number }
  | { type: 'hover'; id: string | number; position: 'before' | 'after' }
  | { type: 'end' }

const _initial: State = { draggingId: null, hoverId: null, position: 'before' }

function _reduce(state: State, action: Action): State {
  if (action.type === 'start') {
    return { draggingId: action.id, hoverId: null, position: 'before' }
  }
  if (action.type === 'hover') {
    return { ...state, hoverId: action.id, position: action.position }
  }
  return _initial
}

interface DraggableItemHandle {
  draggable: boolean
  onDragStart: (e: React.DragEvent<HTMLElement>) => void
  onDragEnd: () => void
}

interface Props<T extends Item> {
  items: T[]
  render: (
    item: T, index: number, handleProps: DraggableItemHandle,
  ) => React.ReactNode
  onReorder: (nextIds: Array<T['id']>) => void
  className?: string
}

export default function DraggableList<T extends Item>({
  items, render, onReorder, className,
}: Props<T>) {
  const [state, dispatch] = useReducer(_reduce, _initial)

  const onDrop = () => {
    if (!state.draggingId || !state.hoverId) { dispatch({ type: 'end' }); return }
    const src = items.findIndex((i) => i.id === state.draggingId)
    const target = items.findIndex((i) => i.id === state.hoverId)
    if (src < 0 || target < 0 || src === target) {
      dispatch({ type: 'end' }); return
    }
    const moving = items[src]
    const without = items.filter((i) => i.id !== state.draggingId)
    let insertAt = without.findIndex((i) => i.id === state.hoverId)
    if (state.position === 'after') insertAt += 1
    const next = [...without]
    next.splice(insertAt, 0, moving)
    onReorder(next.map((i) => i.id))
    dispatch({ type: 'end' })
  }

  return (
    <div className={className}>
      {items.map((item, idx) => {
        const isHovered = state.hoverId === item.id && state.draggingId !== item.id
        return (
          <div
            key={item.id}
            className={cn(
              'relative transition-transform',
              isHovered && state.position === 'before' && 'author-drop-before',
              isHovered && state.position === 'after' && 'author-drop-after',
              state.draggingId === item.id && 'opacity-50',
            )}
            onDragOver={(e) => {
              if (!state.draggingId || state.draggingId === item.id) return
              e.preventDefault()
              const rect = e.currentTarget.getBoundingClientRect()
              const pos = e.clientY < rect.top + rect.height / 2
                ? 'before' : 'after'
              dispatch({ type: 'hover', id: item.id, position: pos })
            }}
            onDrop={(e) => { e.preventDefault(); onDrop() }}
          >
            {render(item, idx, {
              draggable: true,
              onDragStart: (e) => {
                e.dataTransfer.effectAllowed = 'move'
                dispatch({ type: 'start', id: item.id })
              },
              onDragEnd: () => dispatch({ type: 'end' }),
            })}
          </div>
        )
      })}
    </div>
  )
}

export function DragHandle({
  onDragStart, onDragEnd, title = 'Перетащить',
}: {
  onDragStart: (e: React.DragEvent<HTMLElement>) => void
  onDragEnd: () => void
  title?: string
}) {
  return (
    <span
      draggable
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      title={title}
      className="inline-flex items-center justify-center cursor-grab
        active:cursor-grabbing text-muted-foreground hover:text-foreground
        p-1 rounded hover:bg-accent"
    >
      <GripVertical className="w-4 h-4" />
    </span>
  )
}
