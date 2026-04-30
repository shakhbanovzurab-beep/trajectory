import { useState } from 'react'
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  closestCenter,
  PointerSensor,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  SortableContext,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { KanbanCard } from '@/src/lib/sideJobApi'
import KanbanCardItem from './KanbanCardItem'
import CardModal from './CardModal'

type Column = 'todo' | 'in_progress' | 'done'

const COLUMNS: { id: Column; label: string }[] = [
  { id: 'todo', label: 'К выполнению' },
  { id: 'in_progress', label: 'В работе' },
  { id: 'done', label: 'Готово' },
]

interface Props {
  jobId: string
  cards: KanbanCard[]
  onReorder: (cardId: number, column: Column, beforeId?: number, afterId?: number) => Promise<void>
  onCardUpdated: (card: KanbanCard) => void
}

export default function Kanban({ jobId, cards, onReorder, onCardUpdated }: Props) {
  const [activeId, setActiveId] = useState<number | null>(null)
  const [openCard, setOpenCard] = useState<KanbanCard | null>(null)

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))

  const byCol = (col: Column) => cards.filter(c => c.column_name === col).sort((a, b) => a.position - b.position)

  const handleDragStart = (e: DragStartEvent) => setActiveId(e.active.id as number)

  const handleDragEnd = async (e: DragEndEvent) => {
    setActiveId(null)
    const { active, over } = e
    if (!over || active.id === over.id) return

    const card = cards.find(c => c.id === active.id)
    if (!card) return

    const overCard = cards.find(c => c.id === over.id)
    const col = (overCard?.column_name ?? card.column_name) as Column
    const colCards = byCol(col).filter(c => c.id !== card.id)
    const overIdx = colCards.findIndex(c => c.id === over.id)
    const beforeId = colCards[overIdx - 1]?.id
    const afterId = colCards[overIdx]?.id
    await onReorder(card.id, col, beforeId, afterId)
  }

  const activeCard = cards.find(c => c.id === activeId)

  return (
    <>
      <DndContext sensors={sensors} collisionDetection={closestCenter} onDragStart={handleDragStart} onDragEnd={handleDragEnd}>
        <div className="flex gap-4 overflow-x-auto pb-4">
          {COLUMNS.map(col => {
            const colCards = byCol(col.id)
            return (
              <div key={col.id} className="flex-shrink-0 w-72 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-medium">{col.label}</span>
                  <span className="text-xs text-muted-foreground">{colCards.length}</span>
                </div>
                <div className="bg-muted/30 rounded-lg p-2 min-h-[200px] space-y-2">
                  <SortableContext items={colCards.map(c => c.id)} strategy={verticalListSortingStrategy}>
                    {colCards.map(card => (
                      <KanbanCardItem key={card.id} card={card} onOpen={setOpenCard} />
                    ))}
                  </SortableContext>
                </div>
              </div>
            )
          })}
        </div>
        <DragOverlay>
          {activeCard ? <KanbanCardItem card={activeCard} onOpen={() => null} /> : null}
        </DragOverlay>
      </DndContext>

      {openCard && (
        <CardModal
          jobId={jobId}
          card={openCard}
          onClose={() => setOpenCard(null)}
          onUpdated={updated => {
            onCardUpdated(updated)
            setOpenCard(updated)
          }}
        />
      )}
    </>
  )
}
