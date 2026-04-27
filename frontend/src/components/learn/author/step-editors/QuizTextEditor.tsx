import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { Textarea } from '@/src/components/ui/textarea'
import { X } from 'lucide-react'
import { useState } from 'react'
import type { QuizTextContent } from '@/src/components/learn/author/stepRegistry'

interface Props {
  value: QuizTextContent
  onChange: (value: QuizTextContent) => void
}

export default function QuizTextEditor({ value, onChange }: Props) {
  const [draft, setDraft] = useState('')

  const addAnswer = () => {
    const t = draft.trim()
    if (!t || value.accept.includes(t)) return
    onChange({ ...value, accept: [...value.accept, t] })
    setDraft('')
  }

  const removeAnswer = (idx: number) =>
    onChange({ ...value, accept: value.accept.filter((_, i) => i !== idx) })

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
      <label className="block space-y-1">
        <span className="text-xs font-medium text-muted-foreground">
          Плейсхолдер поля ввода
        </span>
        <Input
          value={value.placeholder}
          onChange={(e) => onChange({ ...value, placeholder: e.target.value })}
          placeholder="Например: одно слово"
        />
      </label>
      <div className="space-y-2">
        <span className="text-xs font-medium text-muted-foreground">
          Принимаемые ответы
        </span>
        <div className="flex flex-wrap gap-2">
          {value.accept.map((a) => (
            <span key={a} className="author-chip">
              {a}
              <button
                type="button"
                onClick={() => removeAnswer(value.accept.indexOf(a))}
              >
                <X className="w-3 h-3" />
              </button>
            </span>
          ))}
        </div>
        <div className="flex gap-2">
          <Input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); addAnswer() } }}
            placeholder="Новый допустимый ответ"
          />
          <Button variant="outline" onClick={addAnswer}>Добавить</Button>
        </div>
      </div>
      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={value.case_sensitive}
          onChange={(e) => onChange({ ...value, case_sensitive: e.target.checked })}
        />
        Учитывать регистр
      </label>
      <label className="block space-y-1">
        <span className="text-xs font-medium text-muted-foreground">
          Объяснение при правильном ответе
        </span>
        <Textarea
          rows={2}
          value={value.explanation_correct}
          onChange={(e) => onChange({ ...value, explanation_correct: e.target.value })}
        />
      </label>
      <label className="block space-y-1">
        <span className="text-xs font-medium text-muted-foreground">
          Объяснение при неправильном ответе
        </span>
        <Textarea
          rows={2}
          value={value.explanation_wrong}
          onChange={(e) => onChange({ ...value, explanation_wrong: e.target.value })}
        />
      </label>
    </div>
  )
}
