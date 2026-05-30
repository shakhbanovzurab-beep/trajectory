import { useReducer, useEffect } from 'react'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { X, Plus } from 'lucide-react'
import { toast } from 'sonner'
import { sideJobApi, KanbanCard, CardLogEntry } from '@/src/lib/sideJobApi'
import Timeline from './Timeline'

interface Props {
  jobId: string
  card: KanbanCard
  onClose: () => void
  onUpdated: (card: KanbanCard) => void
}

interface ModalState {
  title: string
  description: string
  saving: boolean
  newComment: string
  newFileUrl: string
  newFileName: string
  log: CardLogEntry[]
}

type ModalAction =
  | { type: 'set'; field: keyof ModalState; value: string | boolean | CardLogEntry[] }
  | { type: 'logLoaded'; log: CardLogEntry[] }

function reducer(s: ModalState, a: ModalAction): ModalState {
  if (a.type === 'logLoaded') return { ...s, log: a.log }
  return { ...s, [a.field]: a.value }
}

function initState(card: KanbanCard): ModalState {
  return {
    title: card.title,
    description: card.description ?? '',
    saving: false,
    newComment: '',
    newFileUrl: '',
    newFileName: '',
    log: [],
  }
}

function useCardModal(jobId: string, card: KanbanCard, onUpdated: (c: KanbanCard) => void) {
  const [s, dispatch] = useReducer(reducer, card, initState)

  const set = (field: keyof ModalState) =>
    (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>) =>
      dispatch({ type: 'set', field, value: e.target.value })

  useEffect(() => {
    sideJobApi.getLog(jobId, card.id).then(log => dispatch({ type: 'logLoaded', log })).catch(() => null)
  }, [jobId, card.id])

  const save = async () => {
    dispatch({ type: 'set', field: 'saving', value: true })
    try {
      const updated = await sideJobApi.updateCard(jobId, card.id, { title: s.title, description: s.description })
      onUpdated(updated)
      toast.success('Сохранено')
    } catch {
      toast.error('Ошибка сохранения')
    } finally {
      dispatch({ type: 'set', field: 'saving', value: false })
    }
  }

  const addComment = async () => {
    if (!s.newComment.trim()) return
    try {
      await sideJobApi.addComment(jobId, card.id, s.newComment)
      dispatch({ type: 'set', field: 'newComment', value: '' })
      toast.success('Комментарий добавлен')
    } catch {
      toast.error('Ошибка')
    }
  }

  const addFile = async () => {
    if (!s.newFileUrl.trim() || !s.newFileName.trim()) return
    try {
      await sideJobApi.addFile(jobId, card.id, { url: s.newFileUrl, name: s.newFileName })
      dispatch({ type: 'set', field: 'newFileUrl', value: '' })
      dispatch({ type: 'set', field: 'newFileName', value: '' })
      toast.success('Файл добавлен')
    } catch {
      toast.error('Ошибка')
    }
  }

  return { s, set, save, addComment, addFile }
}

export default function CardModal({ jobId, card, onClose, onUpdated }: Props) {
  const { s, set, save, addComment, addFile } = useCardModal(jobId, card, onUpdated)

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
      <div className="bg-background rounded-xl w-full max-w-lg max-h-[90vh] overflow-y-auto shadow-xl">
        <div className="flex items-center justify-between p-4 border-b">
          <h2 className="font-semibold">Карточка задачи</h2>
          <button type="button" onClick={onClose}><X className="size-4" /></button>
        </div>

        <div className="p-4 space-y-4">
          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground">Заголовок</label>
            <Input value={s.title} onChange={set('title')} />
          </div>

          <div className="space-y-1">
            <label className="text-xs font-medium text-muted-foreground">Описание</label>
            <textarea aria-label="Имя файла"
              value={s.description}
              onChange={set('description')}
              rows={4}
              className="w-full p-2 rounded border border-input bg-background text-sm"
            />
          </div>

          <Button size="sm" onClick={save} disabled={Boolean(s.saving)}>Сохранить</Button>

          <div className="border-t pt-3 space-y-2">
            <p className="text-xs font-medium text-muted-foreground">Файлы (ссылки)</p>
            <div className="flex gap-2">
              <Input placeholder="Имя файла" value={s.newFileName} onChange={set('newFileName')} />
              <Input placeholder="URL" value={s.newFileUrl} onChange={set('newFileUrl')} />
              <Button size="icon" variant="outline" onClick={addFile}><Plus className="size-4" /></Button>
            </div>
          </div>

          <div className="border-t pt-3 space-y-2">
            <p className="text-xs font-medium text-muted-foreground">Комментарии</p>
            <div className="flex gap-2">
              <Input
                placeholder="Добавить комментарий…"
                value={s.newComment}
                onChange={set('newComment')}
                onKeyDown={e => e.key === 'Enter' && addComment()}
              />
              <Button size="icon" variant="outline" onClick={addComment}><Plus className="size-4" /></Button>
            </div>
          </div>

          <div className="border-t pt-3 space-y-1">
            <p className="text-xs font-medium text-muted-foreground">История</p>
            <Timeline entries={s.log} />
          </div>
        </div>
      </div>
    </div>
  )
}
