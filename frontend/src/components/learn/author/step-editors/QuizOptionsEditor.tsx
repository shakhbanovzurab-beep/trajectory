import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { Textarea } from '@/src/components/ui/textarea'
import { Plus, Trash2 } from 'lucide-react'
import type { QuizOption } from '@/src/components/learn/author/stepRegistry'
import DraggableList, {
  DragHandle,
} from '@/src/components/learn/author/DraggableList'

function _newOption(prefix: string): QuizOption {
  const id = `${prefix}-${Math.random().toString(36).slice(2, 7)}`
  return { id, text: '', is_correct: false, explanation: '' }
}

interface Props {
  prompt: string
  options: QuizOption[]
  selectKind: 'radio' | 'checkbox'
  onChange: (prompt: string, options: QuizOption[]) => void
}

export default function QuizOptionsEditor({
  prompt, options, selectKind, onChange,
}: Props) {
  const updateOption = (idx: number, patch: Partial<QuizOption>) =>
    onChange(prompt, options.map((o, i) => (i === idx ? { ...o, ...patch } : o)))

  const markCorrect = (idx: number) => {
    if (selectKind === 'radio') {
      onChange(prompt, options.map((o, i) => ({ ...o, is_correct: i === idx })))
    } else {
      updateOption(idx, { is_correct: !options[idx].is_correct })
    }
  }

  const addOption = () =>
    onChange(prompt, [...options, _newOption(selectKind === 'radio' ? 's' : 'm')])

  const removeOption = (id: string) =>
    onChange(prompt, options.filter((o) => o.id !== id))

  const reorder = (ids: Array<string | number>) => {
    const byId = new Map(options.map((o) => [o.id, o]))
    const next = ids.flatMap((id) => {
      const hit = byId.get(String(id))
      return hit ? [hit] : []
    })
    onChange(prompt, next)
  }

  return (
    <div className="space-y-4">
      <label className="block space-y-1">
        <span className="text-xs font-medium text-muted-foreground">
          Вопрос (markdown)
        </span>
        <Textarea
          rows={2}
          value={prompt}
          onChange={(e) => onChange(e.target.value, options)}
          placeholder="Что такое…?"
        />
      </label>
      <div className="space-y-2">
        <p className="text-xs font-medium text-muted-foreground">Варианты ответов</p>
        <DraggableList
          items={options}
          onReorder={reorder}
          render={(opt, idx, handle) => (
            <div className="flex items-start gap-2 p-3 rounded-md border border-border bg-card/50 mb-2">
              <DragHandle
                onDragStart={handle.onDragStart}
                onDragEnd={handle.onDragEnd}
              />
              <label className="flex items-center gap-2 pt-1.5 cursor-pointer">
                <input
                  type={selectKind}
                  name={selectKind === 'radio' ? 'quiz-correct' : undefined}
                  checked={opt.is_correct}
                  onChange={() => markCorrect(idx)}
                />
                <span className="text-xs text-muted-foreground">правильный</span>
              </label>
              <div className="flex-1 min-w-0 space-y-1.5">
                <Input
                  value={opt.text}
                  onChange={(e) => updateOption(idx, { text: e.target.value })}
                  placeholder="Текст варианта"
                />
                <Textarea
                  rows={2}
                  value={opt.explanation}
                  onChange={(e) => updateOption(idx, { explanation: e.target.value })}
                  placeholder="Объяснение — почему верно или неверно"
                  className="text-sm"
                />
              </div>
              <Button
                size="sm" variant="ghost"
                className="text-rose-500 hover:text-rose-600"
                onClick={() => removeOption(opt.id)}
                title="Удалить вариант"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            </div>
          )}
        />
        <Button variant="outline" size="sm" onClick={addOption}>
          <Plus className="w-3.5 h-3.5 mr-1" /> Добавить вариант
        </Button>
      </div>
    </div>
  )
}
