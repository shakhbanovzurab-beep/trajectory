import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { Textarea } from '@/src/components/ui/textarea'
import { Plus, Trash2 } from 'lucide-react'
import type {
  QuizMatchContent, QuizMatchItem, QuizMatchPair,
} from '@/src/components/learn/author/stepRegistry'

function _newItem(side: 'l' | 'r'): QuizMatchItem {
  return { id: `${side}-${Math.random().toString(36).slice(2, 7)}`, text: '' }
}

interface Props {
  value: QuizMatchContent
  onChange: (value: QuizMatchContent) => void
}

export default function QuizMatchEditor({ value, onChange }: Props) {
  const updateItem = (side: 'left' | 'right', id: string, text: string) => {
    const arr = value[side].map((x) => (x.id === id ? { ...x, text } : x))
    onChange({ ...value, [side]: arr })
  }
  const addItem = (side: 'left' | 'right') => {
    const prefix = side === 'left' ? 'l' : 'r'
    onChange({ ...value, [side]: [...value[side], _newItem(prefix)] })
  }
  const removeItem = (side: 'left' | 'right', id: string) => {
    onChange({
      ...value,
      [side]: value[side].filter((x) => x.id !== id),
      pairs: value.pairs.filter((p) => p[side] !== id),
    })
  }

  const isPair = (left: string, right: string) =>
    value.pairs.some((p) => p.left === left && p.right === right)

  const togglePair = (left: string, right: string) => {
    const exists = isPair(left, right)
    let next: QuizMatchPair[]
    if (exists) {
      next = value.pairs.filter((p) => !(p.left === left && p.right === right))
    } else {
      const without = value.pairs.filter((p) => p.left !== left && p.right !== right)
      next = [...without, { left, right }]
    }
    onChange({ ...value, pairs: next })
  }

  return (
    <div className="space-y-4">
      <label className="block space-y-1">
        <span className="text-xs font-medium text-muted-foreground">Вопрос</span>
        <Textarea
          rows={2}
          value={value.prompt}
          onChange={(e) => onChange({ ...value, prompt: e.target.value })}
        />
      </label>
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {(['left', 'right'] as const).map((side) => (
          <div key={side} className="space-y-2">
            <p className="text-xs font-medium text-muted-foreground">
              {side === 'left' ? 'Левая колонка' : 'Правая колонка'}
            </p>
            {value[side].map((item) => (
              <div key={item.id} className="flex gap-2">
                <Input
                  value={item.text}
                  onChange={(e) => updateItem(side, item.id, e.target.value)}
                  placeholder={side === 'left' ? 'Алгоритм' : 'Гиперпараметр'}
                />
                <Button
                  size="sm" variant="ghost"
                  className="text-rose-500 hover:text-rose-600"
                  onClick={() => removeItem(side, item.id)}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </div>
            ))}
            <Button variant="outline" size="sm" onClick={() => addItem(side)}>
              <Plus className="w-3.5 h-3.5 mr-1" /> Элемент
            </Button>
          </div>
        ))}
      </div>
      <div className="space-y-2">
        <p className="text-xs font-medium text-muted-foreground">
          Правильные пары (отметьте)
        </p>
        <div className="overflow-x-auto">
          <table className="min-w-full text-sm border-collapse">
            <thead>
              <tr>
                <th className="p-2 text-left"></th>
                {value.right.map((r) => (
                  <th key={r.id} className="p-2 text-center text-xs max-w-[120px]">
                    {r.text || <em className="text-muted-foreground">пусто</em>}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {value.left.map((l) => (
                <tr key={l.id} className="border-t border-border">
                  <td className="p-2 text-xs font-medium max-w-[180px]">
                    {l.text || <em className="text-muted-foreground">пусто</em>}
                  </td>
                  {value.right.map((r) => (
                    <td key={r.id} className="p-2 text-center">
                      <input
                        type="checkbox"
                        checked={isPair(l.id, r.id)}
                        onChange={() => togglePair(l.id, r.id)}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  )
}
