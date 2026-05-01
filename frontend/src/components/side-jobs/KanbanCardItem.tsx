import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { KanbanCard } from '@/src/lib/sideJobApi'
import { GripVertical, Clock } from 'lucide-react'

interface Props {
  card: KanbanCard
  onOpen: (card: KanbanCard) => void
}

export default function KanbanCardItem({ card, onOpen }: Props) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: card.id,
  })

  const style = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.5 : 1,
  }

  const doneCount = card.checklist.filter(i => i.done).length

  return (
    <div
      ref={setNodeRef}
      style={style}
      role="button"
      tabIndex={0}
      className="bg-background rounded-lg border p-3 shadow-sm cursor-pointer hover:border-primary/40 transition-colors"
      onClick={() => onOpen(card)}
      onKeyDown={e => (e.key === 'Enter' || e.key === ' ') && onOpen(card)}
    >
      <div className="flex items-start gap-2">
        <button
          {...attributes}
          {...listeners}
          className="mt-0.5 text-muted-foreground hover:text-foreground cursor-grab"
          onClick={e => e.stopPropagation()}
        >
          <GripVertical className="w-3.5 h-3.5" />
        </button>
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium leading-tight line-clamp-2">{card.title}</p>
          {card.checklist.length > 0 && (
            <p className="text-xs text-muted-foreground mt-1">
              ✓ {doneCount}/{card.checklist.length}
            </p>
          )}
          {card.deadline && (
            <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
              <Clock className="w-3 h-3" />
              {new Date(card.deadline).toLocaleDateString('ru')}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
