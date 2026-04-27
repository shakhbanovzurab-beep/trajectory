import { useReducer } from 'react'
import {
  Dialog, DialogContent, DialogHeader, DialogTitle,
} from '@/src/components/ui/dialog'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'

function slugify(input: string): string {
  return input
    .toLowerCase()
    .replace(/[а-я]/g, (c) => {
      const map: Record<string, string> = {
        а: 'a', б: 'b', в: 'v', г: 'g', д: 'd', е: 'e', ё: 'e',
        ж: 'zh', з: 'z', и: 'i', й: 'y', к: 'k', л: 'l', м: 'm',
        н: 'n', о: 'o', п: 'p', р: 'r', с: 's', т: 't', у: 'u',
        ф: 'f', х: 'h', ц: 'ts', ч: 'ch', ш: 'sh', щ: 'sch',
        ъ: '', ы: 'y', ь: '', э: 'e', ю: 'yu', я: 'ya',
      }
      return map[c] ?? c
    })
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}

interface Props {
  open: boolean
  title: string
  titleLabel?: string
  slugLabel?: string
  onOpenChange: (open: boolean) => void
  onSubmit: (title: string, slug: string) => Promise<void>
}

interface FormState {
  name: string
  slug: string
  slugTouched: boolean
  submitting: boolean
}

type FormAction =
  | { type: 'reset' }
  | { type: 'name'; value: string }
  | { type: 'slug'; value: string }
  | { type: 'submitting'; value: boolean }

const _initState: FormState = {
  name: '', slug: '', slugTouched: false, submitting: false,
}

function _reduce(state: FormState, action: FormAction): FormState {
  switch (action.type) {
    case 'reset': return _initState
    case 'name':
      return {
        ...state, name: action.value,
        slug: state.slugTouched ? state.slug : slugify(action.value),
      }
    case 'slug':
      return { ...state, slug: action.value, slugTouched: true }
    case 'submitting':
      return { ...state, submitting: action.value }
  }
}

export default function AddDialog({
  open, title, titleLabel = 'Название',
  slugLabel = 'Slug (latin-kebab, авто)',
  onOpenChange, onSubmit,
}: Props) {
  const [state, dispatch] = useReducer(_reduce, _initState)
  const { name, slug, submitting } = state

  const handleOpenChange = (next: boolean) => {
    if (next && !open) dispatch({ type: 'reset' })
    onOpenChange(next)
  }

  const slugValid = /^[a-z0-9-]{1,80}$/.test(slug)
  const nameValid = name.trim().length >= 1

  const handleSubmit = async () => {
    if (!slugValid || !nameValid) return
    dispatch({ type: 'submitting', value: true })
    try {
      await onSubmit(name.trim(), slug)
      dispatch({ type: 'reset' })
      onOpenChange(false)
    } finally {
      dispatch({ type: 'submitting', value: false })
    }
  }

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
        </DialogHeader>
        <div className="space-y-3">
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted-foreground">
              {titleLabel}
            </span>
            <Input
              autoFocus
              value={name}
              onChange={(e) => dispatch({ type: 'name', value: e.target.value })}
              placeholder="Например: Линейная регрессия"
              onKeyDown={(e) => { if (e.key === 'Enter') handleSubmit() }}
            />
          </label>
          <label className="block space-y-1">
            <span className="text-xs font-medium text-muted-foreground">
              {slugLabel}
            </span>
            <Input
              value={slug}
              onChange={(e) => dispatch({ type: 'slug', value: e.target.value })}
              placeholder="linear-regression"
              className={slug && !slugValid ? 'border-rose-500' : ''}
            />
            {slug && !slugValid && (
              <span className="text-xs text-rose-500">
                Только латинские буквы, цифры и дефисы
              </span>
            )}
          </label>
        </div>
        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Отмена
          </Button>
          <Button
            onClick={handleSubmit}
            disabled={submitting || !nameValid || !slugValid}
          >
            {submitting ? 'Создаём…' : 'Создать'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
