import { useSortable } from '@dnd-kit/sortable'
import { CSS } from '@dnd-kit/utilities'
import { KanbanCard } from '@/src/lib/sideJobApi'
import { GripVertical, Clock, Pin } from 'lucide-react'
import { cn } from '@/src/lib/utils'

interface Props {
  card: KanbanCard
  onOpen: (card: KanbanCard) => void
  locked?: boolean
}

export default function KanbanCardItem({ card, onOpen, locked = false }: Props) {
  const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
    id: card.id,
    disabled: locked,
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
      title={locked ? 'Требуется решение работодателя' : undefined}
      className={cn(
        'relative bg-background rounded-2xl border p-3 shadow-sm transition-colors',
        locked ? 'cursor-not-allowed opacity-70' : 'cursor-pointer hover:border-primary/40',
        card.is_primary && 'border-primary/50 ring-1 ring-primary/20 bg-primary/[0.03]',
      )}
    >
      <button type="button" aria-label={card.title} onClick={() => onOpen(card)} className="absolute inset-0 cursor-pointer" />
      <div className="flex items-start gap-2">
        <button type="button"
          {...attributes}
          {...listeners}
          disabled={locked}
          className={cn(
            'relative z-10 mt-0.5 text-muted-foreground hover:text-foreground',
            locked ? 'cursor-not-allowed' : 'cursor-grab',
          )}
          onClick={e => e.stopPropagation()}
        >
          {card.is_primary ? <Pin className="size-3.5" /> : <GripVertical className="size-3.5" />}
        </button>
        <div className="flex-1 min-w-0">
          {card.is_primary && (
            <span className="inline-flex items-center text-[10px] font-semibold text-primary uppercase tracking-wide mb-0.5">
              Главная задача
            </span>
          )}
          <p className="text-sm font-medium leading-tight line-clamp-2">{card.title}</p>
          {card.checklist.length > 0 && (
            <p className="text-xs text-muted-foreground mt-1">
              ✓ {doneCount}/{card.checklist.length}
            </p>
          )}
          {card.deadline && (
            <p className="text-xs text-muted-foreground mt-1 flex items-center gap-1">
              <Clock className="size-3" />
              {new Date(card.deadline).toLocaleDateString('ru')}
            </p>
          )}
        </div>
      </div>
    </div>
  )
}
