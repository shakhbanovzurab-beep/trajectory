import { Textarea } from '@/src/components/ui/textarea'
import { Input } from '@/src/components/ui/input'
import { Button } from '@/src/components/ui/button'
import { Plus, Trash2 } from 'lucide-react'
import type { ProjectContent } from '@/src/components/learn/author/stepRegistry'

interface Props {
  value: ProjectContent
  onChange: (value: ProjectContent) => void
}

export default function ProjectContentEditor({ value, onChange }: Props) {
  const updateRubric = (idx: number, raw: string) =>
    onChange({
      ...value,
      rubric: value.rubric.map((r, i) => (i === idx ? raw : r)),
    })

  const addRubric = () =>
    onChange({ ...value, rubric: [...value.rubric, ''] })

  const removeRubric = (idx: number) =>
    onChange({ ...value, rubric: value.rubric.filter((_, i) => i !== idx) })

  return (
    <div className="space-y-4">
      <label className="block space-y-1">
        <span className="text-xs font-medium text-muted-foreground">
          Описание задания (markdown)
        </span>
        <Textarea
          rows={6}
          value={value.description}
          onChange={(e) => onChange({ ...value, description: e.target.value })}
          placeholder="Подробно опишите, что должен сделать студент и что сдать."
        />
      </label>
      <div className="space-y-2">
        <p className="text-xs font-medium text-muted-foreground">Критерии оценки</p>
        {value.rubric.map((r, idx) => (
          <div
            key={`rubric-${r.slice(0, 20) || `empty-${idx}`}`}
            className="flex gap-2"
          >
            <Input
              value={r}
              onChange={(e) => updateRubric(idx, e.target.value)}
              placeholder="Например: EDA (распределения, sparsity)"
            />
            <Button
              size="sm" variant="ghost"
              className="text-rose-500"
              onClick={() => removeRubric(idx)}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          </div>
        ))}
        <Button variant="outline" size="sm" onClick={addRubric}>
          <Plus className="w-3.5 h-3.5 mr-1" /> Критерий
        </Button>
      </div>
    </div>
  )
}
