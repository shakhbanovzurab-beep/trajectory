import { useEffect, useReducer } from 'react'
import { learnApi, type LearnNote } from '@/src/lib/learnApi'
import { Button } from '@/src/components/ui/button'
import { Skeleton } from '@/src/components/ui/skeleton'
import { Bookmark, X, Trash2 } from 'lucide-react'
import { cn } from '@/src/lib/utils'
import { toast } from 'sonner'

interface DrawerState {
  notes: LearnNote[]
  loading: boolean
}

type Action =
  | { type: 'loaded'; notes: LearnNote[] }
  | { type: 'failed' }
  | { type: 'remove'; id: number }

function _reduce(state: DrawerState, action: Action): DrawerState {
  if (action.type === 'loaded') return { notes: action.notes, loading: false }
  if (action.type === 'failed') return { ...state, loading: false }
  if (action.type === 'remove') {
    return { ...state, notes: state.notes.filter((n) => n.id !== action.id) }
  }
  return state
}

interface NotesDrawerProps {
  open: boolean
  onClose: () => void
  courseId: number
  refreshKey: number
  onSelectStep: (stepId: number) => void
}

export default function NotesDrawer({
  open, onClose, courseId, refreshKey, onSelectStep,
}: NotesDrawerProps) {
  const [state, dispatch] = useReducer(_reduce, { notes: [], loading: true })

  useEffect(() => {
    if (!open) return
    learnApi.listNotes({ course_id: courseId })
      .then((notes) => dispatch({ type: 'loaded', notes }))
      .catch(() => dispatch({ type: 'failed' }))
  }, [open, courseId, refreshKey])

  const remove = async (id: number) => {
    try {
      await learnApi.deleteNote(id)
      dispatch({ type: 'remove', id })
      toast.success('Заметка удалена')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка')
    }
  }

  return (
    <>
      {open && (
        <button
          aria-label="Закрыть панель заметок"
          type="button"
          className="fixed inset-0 bg-black/40 z-40 cursor-default"
          onClick={onClose}
        />
      )}
      <aside
        className={cn(
          'fixed top-0 right-0 h-full w-full sm:w-[22rem] bg-card border-l border-border',
          'z-50 transition-transform duration-200 flex flex-col',
          open ? 'translate-x-0' : 'translate-x-full',
        )}
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-border">
          <div className="flex items-center gap-2">
            <Bookmark className="w-4 h-4 text-sky-400" />
            <h2 className="font-semibold">Мои заметки</h2>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose}>
            <X className="w-4 h-4" />
          </Button>
        </div>
        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-3">
          {state.loading ? (
            <>
              <Skeleton className="h-20" /><Skeleton className="h-20" />
            </>
          ) : state.notes.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-10">
              Выделяйте важные места в уроках — они появятся здесь.
            </p>
          ) : (
            state.notes.map((n) => (
              <div key={n.id} className="group rounded-md border border-border p-3 space-y-2">
                <p className="text-sm whitespace-pre-wrap leading-snug">{n.text}</p>
                <div className="flex items-center justify-between gap-2">
                  <button
                    onClick={() => { onSelectStep(n.step_id); onClose() }}
                    className="text-xs text-sky-400 hover:underline truncate"
                  >
                    {n.step_title ?? `Шаг #${n.step_id}`}
                  </button>
                  <button
                    onClick={() => remove(n.id)}
                    className="opacity-0 group-hover:opacity-100 text-muted-foreground hover:text-destructive"
                    title="Удалить"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </aside>
    </>
  )
}
