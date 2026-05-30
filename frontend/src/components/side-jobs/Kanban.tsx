import { useState } from 'react'
import {
  DndContext,
  DragEndEvent,
  DragOverlay,
  DragStartEvent,
  closestCorners,
  PointerSensor,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core'
import {
  SortableContext,
  verticalListSortingStrategy,
} from '@dnd-kit/sortable'
import { Plus } from 'lucide-react'
import { sideJobApi, KanbanCard } from '@/src/lib/sideJobApi'
import { toast } from 'sonner'
import { cn } from '@/src/lib/utils'
import KanbanCardItem from './KanbanCardItem'
import CardModal from './CardModal'

type Column = 'todo' | 'in_progress' | 'done'

interface ColumnMeta {
  id: Column
  label: string
  accent: string
  dot: string
}

const COLUMNS: ColumnMeta[] = [
  { id: 'todo', label: 'К выполнению', accent: 'border-slate-500/30', dot: 'bg-slate-400' },
  { id: 'in_progress', label: 'В работе', accent: 'border-blue-500/30', dot: 'bg-blue-500' },
  { id: 'done', label: 'Готово', accent: 'border-emerald-500/30', dot: 'bg-emerald-500' },
]


interface ColumnProps {
  jobId: string
  meta: ColumnMeta
  cards: KanbanCard[]
  activeId: number | null
  overdue: boolean
  canAdd: boolean
  isOwner: (card: KanbanCard) => boolean
  onOpen: (card: KanbanCard) => void
  onAdded: (card: KanbanCard) => void
}

function ColumnAddRow({ jobId, column, onAdded }: { jobId: string; column: Column; onAdded: (c: KanbanCard) => void }) {
  const [adding, setAdding] = useState(false)
  const [title, setTitle] = useState('')
  const [busy, setBusy] = useState(false)

  const submit = async () => {
    if (!title.trim()) return
    setBusy(true)
    try {
      const card = await sideJobApi.createCard(jobId, { title: title.trim(), column_name: column })
      onAdded(card)
      setTitle(''); setAdding(false)
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка')
    } finally { setBusy(false) }
  }

  if (!adding) {
    return (
      <button
        type="button"
        onClick={() => setAdding(true)}
        className="w-full text-left text-xs text-muted-foreground hover:text-foreground rounded-md px-2 py-1.5 hover:bg-muted/50 transition-colors flex items-center gap-1.5"
      >
        <Plus className="size-3" />Добавить карточку
      </button>
    )
  }

  return (
    <div className="space-y-1.5">
      <textarea aria-label="Название карточки…"
        value={title}
        onChange={e => setTitle(e.target.value)}
        onKeyDown={e => {
          if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); submit() }
          if (e.key === 'Escape') { setAdding(false); setTitle('') }
        }}
        autoFocus
        rows={2}
        placeholder="Название карточки…"
        className="w-full rounded-md border border-input bg-background p-2 text-sm resize-none"
      />
      <div className="flex items-center gap-1.5">
        <button
          type="button"
          onClick={submit}
          disabled={busy || !title.trim()}
          className="rounded-md bg-primary text-primary-foreground text-xs px-2.5 py-1 font-medium disabled:opacity-50"
        >
          Добавить
        </button>
        <button
          type="button"
          onClick={() => { setAdding(false); setTitle('') }}
          className="text-xs text-muted-foreground hover:text-foreground px-2"
        >
          Отмена
        </button>
      </div>
    </div>
  )
}


function Column({ jobId, meta, cards, activeId, overdue, canAdd, isOwner, onOpen, onAdded }: ColumnProps) {
  const { setNodeRef, isOver } = useDroppable({ id: `col:${meta.id}` })
  return (
    <div className="flex flex-col w-80 shrink-0">
      <div className="flex items-center gap-2 p-2">
        <span className={cn('size-2 rounded-full', meta.dot)} />
        <span className="text-sm font-semibold">{meta.label}</span>
        <span className="text-xs text-muted-foreground">{cards.length}</span>
      </div>
      <div
        ref={setNodeRef}
        className={cn(
          'flex-1 rounded-2xl border bg-muted/20 p-2 space-y-2 min-h-[60vh] transition-colors',
          meta.accent,
          isOver && activeId !== null ? 'bg-muted/50 border-primary/50' : '',
        )}
      >
        <SortableContext items={cards.map(c => c.id)} strategy={verticalListSortingStrategy}>
          {cards.map(card => (
            <KanbanCardItem
              key={card.id}
              card={card}
              onOpen={onOpen}
              locked={card.is_primary && overdue && isOwner(card)}
            />
          ))}
        </SortableContext>
        {cards.length === 0 && activeId === null && (
          <p className="text-[11px] text-muted-foreground text-center py-6">Перетащите карточку сюда</p>
        )}
        {canAdd && <ColumnAddRow jobId={jobId} column={meta.id} onAdded={onAdded} />}
      </div>
    </div>
  )
}


interface Props {
  jobId: string
  cards: KanbanCard[]
  currentUserId: string | undefined
  overdue: boolean
  canAddCards: boolean
  onReorder: (cardId: number, column: Column, beforeId?: number, afterId?: number) => Promise<void>
  onCardUpdated: (card: KanbanCard) => void
  onCardAdded: (card: KanbanCard) => void
  onPrimaryMoved?: (column: Column, card: KanbanCard) => void
}


function resolveColumn(overId: string | number, cards: KanbanCard[]): Column | null {
  const raw = String(overId)
  if (raw.startsWith('col:')) return raw.slice(4) as Column
  const numeric = Number(raw)
  const overCard = cards.find(c => c.id === numeric)
  return overCard ? (overCard.column_name as Column) : null
}


export default function Kanban({
  jobId, cards, currentUserId, overdue, canAddCards,
  onReorder, onCardUpdated, onCardAdded, onPrimaryMoved,
}: Props) {
  const [activeId, setActiveId] = useState<number | null>(null)
  const [openCard, setOpenCard] = useState<KanbanCard | null>(null)

  const sensors = useSensors(useSensor(PointerSensor, { activationConstraint: { distance: 5 } }))

  const isOwner = (card: KanbanCard): boolean =>
    !!currentUserId && (card.assignee_id === currentUserId || (card.is_primary && !card.assignee_id))

  const byCol = (col: Column) =>
    cards.filter(c => c.column_name === col).sort((a, b) => a.position - b.position)

  const handleDragStart = (e: DragStartEvent) => setActiveId(e.active.id as number)

  const handleDragEnd = async (e: DragEndEvent) => {
    setActiveId(null)
    const { active, over } = e
    if (!over) return
    const card = cards.find(c => c.id === active.id)
    if (!card) return
    if (card.is_primary && overdue && isOwner(card)) {
      toast.error('Подработка просрочена — требуется решение работодателя')
      return
    }
    const targetCol = resolveColumn(over.id, cards)
    if (!targetCol) return
    if (active.id === over.id && targetCol === card.column_name) return

    const colCards = byCol(targetCol).filter(c => c.id !== card.id)
    const overIdNum = Number(over.id)
    const overIdx = colCards.findIndex(c => c.id === overIdNum)
    const beforeId = overIdx >= 0 ? colCards[overIdx - 1]?.id : colCards[colCards.length - 1]?.id
    const afterId = overIdx >= 0 ? colCards[overIdx]?.id : undefined
    await onReorder(card.id, targetCol, beforeId, afterId)
    if (card.is_primary && onPrimaryMoved && targetCol !== card.column_name) {
      onPrimaryMoved(targetCol, card)
    }
  }

  const activeCard = cards.find(c => c.id === activeId)

  return (
    <>
      <DndContext
        sensors={sensors}
        collisionDetection={closestCorners}
        onDragStart={handleDragStart}
        onDragEnd={handleDragEnd}
      >
        <div className="flex gap-4 overflow-x-auto pb-4 -mx-2 px-2">
          {COLUMNS.map(meta => (
            <Column
              key={meta.id}
              jobId={jobId}
              meta={meta}
              cards={byCol(meta.id)}
              activeId={activeId}
              overdue={overdue}
              canAdd={canAddCards}
              isOwner={isOwner}
              onOpen={setOpenCard}
              onAdded={onCardAdded}
            />
          ))}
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
