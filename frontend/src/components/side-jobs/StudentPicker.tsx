import { useState, useEffect, useRef } from 'react'
import { Input } from '@/src/components/ui/input'

export interface StudentHit {
  id: string
  name: string
  job_title: string | null
}

interface Props {
  selected: StudentHit | null
  onSelect: (s: StudentHit | null) => void
}

async function searchStudents(q: string): Promise<StudentHit[]> {
  const token = localStorage.getItem('auth_token')
  const res = await fetch(`/api/dm/search-users?q=${encodeURIComponent(q)}`, {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  })
  return res.ok ? res.json() : []
}

export default function StudentPicker({ selected, onSelect }: Props) {
  const [query, setQuery] = useState(selected?.name ?? '')
  const [results, setResults] = useState<StudentHit[]>([])
  const [open, setOpen] = useState(false)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)

  // Sync the input to the selected student during render (React-recommended
  // "adjust state on prop change" pattern) instead of via an effect.
  const prevSelectedRef = useRef(selected)
  if (selected !== prevSelectedRef.current) {
    prevSelectedRef.current = selected
    setQuery(selected?.name ?? '')
  }

  const handleChange = (val: string) => {
    setQuery(val)
    onSelect(null)
    if (timer.current) clearTimeout(timer.current)
    if (val.trim().length < 2) { setResults([]); setOpen(false); return }
    timer.current = setTimeout(async () => {
      const hits = await searchStudents(val).catch(() => [])
      setResults(hits)
      setOpen(hits.length > 0)
    }, 300)
  }

  const pick = (s: StudentHit) => {
    onSelect(s)
    setQuery(s.name)
    setOpen(false)
  }

  return (
    <div className="relative mt-2">
      <Input value={query} onChange={e => handleChange(e.target.value)} placeholder="Поиск студента по имени…" />
      {open && (
        <div className="absolute z-10 w-full mt-1 border rounded-md bg-background shadow-md max-h-52 overflow-auto">
          {results.map(s => (
            <button
              key={s.id}
              type="button"
              onClick={() => pick(s)}
              className="w-full text-left px-3 py-2 text-sm hover:bg-muted border-b last:border-0"
            >
              <div className="font-medium">{s.name}</div>
              {s.job_title && <div className="text-xs text-muted-foreground">{s.job_title}</div>}
            </button>
          ))}
        </div>
      )}
      {selected && <p className="mt-1 text-xs text-green-600">✓ Выбран: {selected.name}</p>}
    </div>
  )
}
