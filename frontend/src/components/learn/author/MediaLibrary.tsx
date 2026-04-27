import { useEffect, useReducer, useRef } from 'react'
import { Upload, Trash2, Copy, ImageIcon, Loader2 } from 'lucide-react'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from '@/src/components/ui/dialog'
import { Button } from '@/src/components/ui/button'
import { learnExtApi, type MediaItem } from '@/src/lib/learnApiExt'
import { toast } from 'sonner'

interface State {
  items: MediaItem[]
  loading: boolean
  uploading: boolean
}

type Action =
  | { type: 'loaded'; items: MediaItem[] }
  | { type: 'uploading'; value: boolean }
  | { type: 'add'; item: MediaItem }
  | { type: 'remove'; id: number }

const _initial: State = { items: [], loading: true, uploading: false }

function _reduce(state: State, action: Action): State {
  switch (action.type) {
    case 'loaded': return { ...state, items: action.items, loading: false }
    case 'uploading': return { ...state, uploading: action.value }
    case 'add': return { ...state, items: [action.item, ...state.items] }
    case 'remove': return {
      ...state, items: state.items.filter((x) => x.id !== action.id),
    }
  }
}

interface Props {
  slug: string
  open: boolean
  onClose: () => void
  onInsert: (item: MediaItem) => void
}

export default function MediaLibrary({ slug, open, onClose, onInsert }: Props) {
  const [state, dispatch] = useReducer(_reduce, _initial)
  const fileRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    (async () => {
      try {
        const items = await learnExtApi.listMedia(slug)
        dispatch({ type: 'loaded', items })
      } catch (e) {
        toast.error(e instanceof Error ? e.message : 'Не удалось загрузить медиа')
      }
    })()
  }, [open, slug])

  const upload = async (file: File) => {
    dispatch({ type: 'uploading', value: true })
    try {
      const item = await learnExtApi.uploadMedia(slug, file)
      dispatch({ type: 'add', item })
      toast.success('Загружено')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка загрузки')
    } finally {
      dispatch({ type: 'uploading', value: false })
    }
  }

  const remove = async (id: number) => {
    if (!confirm('Удалить файл из библиотеки?')) return
    try {
      await learnExtApi.deleteMedia(slug, id)
      dispatch({ type: 'remove', id })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка удаления')
    }
  }

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!v) onClose() }}>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ImageIcon className="w-4 h-4" />
            Библиотека медиа
          </DialogTitle>
        </DialogHeader>

        <div className="flex items-center gap-2">
          <Button
            onClick={() => fileRef.current?.click()} disabled={state.uploading}
          >
            {state.uploading ? (
              <Loader2 className="w-4 h-4 mr-2 animate-spin" />
            ) : (
              <Upload className="w-4 h-4 mr-2" />
            )}
            Загрузить файл
          </Button>
          <input
            ref={fileRef} type="file" className="hidden"
            accept="image/*,video/mp4,video/webm,audio/*,application/pdf,.gif,.svg"
            onChange={(e) => {
              const f = e.target.files?.[0]
              if (f) upload(f)
              if (fileRef.current) fileRef.current.value = ''
            }}
          />
          <span className="text-xs text-muted-foreground">
            PNG · JPG · GIF · WebP · SVG · MP4 · WebM · PDF. До 50 МБ.
          </span>
        </div>

        <div className="grid grid-cols-3 md:grid-cols-4 gap-3 max-h-[60vh] overflow-y-auto">
          {state.items.map((m) => (
            <div key={m.id} className="group relative rounded border border-border
              overflow-hidden">
              {m.mime_type.startsWith('image/') ? (
                <img src={m.url} alt={m.alt ?? m.filename}
                  className="w-full h-24 object-cover" />
              ) : (
                <div className="w-full h-24 flex items-center justify-center bg-muted/40
                  text-xs text-muted-foreground">{m.mime_type}</div>
              )}
              <div className="absolute inset-x-0 bottom-0 bg-background/90 text-xs
                px-2 py-1 truncate">{m.filename}</div>
              <div className="absolute inset-0 opacity-0 group-hover:opacity-100
                transition-opacity flex items-center justify-center gap-2 bg-black/50">
                <Button size="sm" onClick={() => onInsert(m)}>
                  Вставить
                </Button>
                <Button size="sm" variant="outline"
                  onClick={() => navigator.clipboard.writeText(m.url)}>
                  <Copy className="w-3.5 h-3.5" />
                </Button>
                <Button size="sm" variant="ghost" className="text-rose-400"
                  onClick={() => remove(m.id)}>
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </div>
            </div>
          ))}
          {!state.loading && state.items.length === 0 && (
            <div className="col-span-full text-center text-sm text-muted-foreground py-8">
              Пока ничего не загружено.
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}
