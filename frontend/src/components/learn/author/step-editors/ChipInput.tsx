import { useState } from 'react'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { X } from 'lucide-react'

interface Props {
  label: string
  values: string[]
  onChange: (values: string[]) => void
  placeholder?: string
}

export default function ChipInput({
  label, values, onChange, placeholder,
}: Props) {
  const [draft, setDraft] = useState('')
  const add = () => {
    const t = draft.trim()
    if (!t || values.includes(t)) return
    onChange([...values, t])
    setDraft('')
  }
  const remove = (v: string) => onChange(values.filter((x) => x !== v))

  return (
    <div className="space-y-1">
      <span className="text-xs font-medium text-muted-foreground">{label}</span>
      <div className="flex flex-wrap gap-2 mb-1">
        {values.map((v) => (
          <span key={v} className="author-chip">
            {v}
            <button type="button" onClick={() => remove(v)}>
              <X className="w-3 h-3" />
            </button>
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <Input
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); add() } }}
          placeholder={placeholder ?? 'Новый элемент'}
        />
        <Button variant="outline" onClick={add}>Добавить</Button>
      </div>
    </div>
  )
}
