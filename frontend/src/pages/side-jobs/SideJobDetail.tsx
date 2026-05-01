import { useEffect, useReducer, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { Button } from '@/src/components/ui/button'
import { Plus } from 'lucide-react'
import { toast } from 'sonner'
import {
  sideJobApi,
  SideJob,
  SideJobHandshake,
  SideJobInvitation,
  KanbanCard,
} from '@/src/lib/sideJobApi'
import Kanban from '@/src/components/side-jobs/Kanban'
import HandshakeBanner from '@/src/components/side-jobs/HandshakeBanner'
import InvitationBanner from '@/src/components/side-jobs/InvitationBanner'
import RatingDialog from '@/src/components/side-jobs/RatingDialog'
import { useAppStore } from '@/src/lib/store'

interface State {
  job: SideJob | null
  handshakes: SideJobHandshake[]
  cards: KanbanCard[]
  invitation: SideJobInvitation | null
  loading: boolean
}

type Action =
  | { type: 'loaded'; job: SideJob; handshakes: SideJobHandshake[]; cards: KanbanCard[]; invitation: SideJobInvitation | null }
  | { type: 'job_reloaded'; job: SideJob }
  | { type: 'invitation_cleared' }
  | { type: 'handshake'; hs: SideJobHandshake }
  | { type: 'card_updated'; card: KanbanCard }
  | { type: 'card_added'; card: KanbanCard }

function reducer(s: State, a: Action): State {
  switch (a.type) {
    case 'loaded': return { ...s, job: a.job, handshakes: a.handshakes, cards: a.cards, invitation: a.invitation, loading: false }
    case 'job_reloaded': return { ...s, job: a.job }
    case 'invitation_cleared': return { ...s, invitation: null }
    case 'handshake': return { ...s, handshakes: [...s.handshakes.filter(h => h.party !== a.hs.party), a.hs] }
    case 'card_updated': return { ...s, cards: s.cards.map(c => c.id === a.card.id ? a.card : c) }
    case 'card_added': return { ...s, cards: [...s.cards, a.card] }
    default: return s
  }
}

const INITIAL: State = { job: null, handshakes: [], cards: [], invitation: null, loading: true }

export default function SideJobDetail() {
  const { id } = useParams<{ id: string }>()
  const navigate = useNavigate()
  const user = useAppStore(s => s.user)
  const [state, dispatch] = useReducer(reducer, INITIAL)
  const [showRating, setShowRating] = useState(false)
  const [addingCard, setAddingCard] = useState(false)
  const [newCardTitle, setNewCardTitle] = useState('')

  useEffect(() => {
    if (!id) return
    Promise.all([
      sideJobApi.get(id),
      sideJobApi.getHandshakes(id).catch(() => [] as SideJobHandshake[]),
      sideJobApi.listCards(id).catch(() => [] as KanbanCard[]),
      sideJobApi.myInvitation(id),
    ]).then(([job, handshakes, cards, invitation]) => dispatch({ type: 'loaded', job, handshakes, cards, invitation }))
      .catch(() => toast.error('Ошибка загрузки'))
  }, [id])

  const reloadAll = async () => {
    if (!id) return
    const [job, handshakes, cards] = await Promise.all([
      sideJobApi.get(id),
      sideJobApi.getHandshakes(id).catch(() => [] as SideJobHandshake[]),
      sideJobApi.listCards(id).catch(() => [] as KanbanCard[]),
    ])
    dispatch({ type: 'loaded', job, handshakes, cards, invitation: null })
  }

  if (state.loading || !state.job || !id) {
    return <p className="p-6 text-sm text-muted-foreground">Загрузка…</p>
  }

  const { job, handshakes, cards, invitation } = state
  const isEmployer = job.employer_id === user?.id
  const party = isEmployer ? 'employer' : 'student'
  const bothSigned = handshakes.length >= 2
  const canRate = (job.status === 'ACCEPTED' || job.status === 'CLOSED')

  const handleReorder = async (cardId: number, column: 'todo' | 'in_progress' | 'done', beforeId?: number, afterId?: number) => {
    const updated = await sideJobApi.reorderCard(id, { card_id: cardId, column_name: column, before_id: beforeId, after_id: afterId })
    dispatch({ type: 'card_updated', card: updated })
  }

  const addCard = async () => {
    if (!newCardTitle.trim()) return
    const card = await sideJobApi.createCard(id, { title: newCardTitle, column_name: 'todo' })
    dispatch({ type: 'card_added', card })
    setNewCardTitle('')
    setAddingCard(false)
  }

  const rateeId = isEmployer ? (job.assigned_student_id ?? '') : job.employer_id

  return (
    <div className="max-w-5xl mx-auto p-6 space-y-6">
      <div className="space-y-1">
        <h1 className="text-xl font-bold">{job.title}</h1>
        <p className="text-sm text-muted-foreground">{job.description}</p>
      </div>

      {invitation?.status === 'pending' && !isEmployer && (
        <InvitationBanner
          jobId={id}
          onAccepted={reloadAll}
          onDeclined={() => navigate('/side-jobs')}
        />
      )}

      <HandshakeBanner
        jobId={id}
        party={party}
        handshakes={handshakes}
        onSigned={hs => dispatch({ type: 'handshake', hs })}
        job={job}
        userEmail={user?.email ?? ''}
      />

      {!bothSigned && (
        <div className="rounded-lg border border-dashed p-8 text-center text-sm text-muted-foreground">
          Канбан-доска откроется после того, как обе стороны подпишут соглашение
        </div>
      )}

      {bothSigned && (
        <>
          <div className="flex items-center justify-between">
            <p className="text-sm font-medium">Задачи</p>
            <Button size="sm" variant="outline" onClick={() => setAddingCard(v => !v)}>
              <Plus className="w-4 h-4 mr-1" />Добавить карточку
            </Button>
          </div>

          {addingCard && (
            <div className="flex gap-2">
              <input
                className="flex-1 px-3 py-1.5 rounded border border-input bg-background text-sm"
                placeholder="Название карточки…"
                value={newCardTitle}
                onChange={e => setNewCardTitle(e.target.value)}
                onKeyDown={e => e.key === 'Enter' && addCard()}
                autoFocus
              />
              <Button size="sm" onClick={addCard}>Добавить</Button>
              <Button size="sm" variant="ghost" onClick={() => setAddingCard(false)}>Отмена</Button>
            </div>
          )}

          <Kanban
            jobId={id}
            cards={cards}
            onReorder={handleReorder}
            onCardUpdated={card => dispatch({ type: 'card_updated', card })}
          />
        </>
      )}

      {canRate && !showRating && (
        <Button variant="outline" onClick={() => setShowRating(true)}>Оставить оценку</Button>
      )}
      {canRate && showRating && (
        <RatingDialog
          jobId={id}
          rateeId={rateeId}
          rateeName={isEmployer ? 'студента' : 'работодателя'}
          onDone={() => setShowRating(false)}
        />
      )}
    </div>
  )
}
