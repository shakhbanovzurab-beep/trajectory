import { useMemo, useState } from 'react'
import type { LearnStep } from '@/src/lib/learnApi'
import { ChevronDown, ChevronUp } from 'lucide-react'
import { cn } from '@/src/lib/utils'

interface Column {
  key: string
  label: string
  type?: 'number' | 'text' | 'date'
}

type Row = Record<string, unknown>

function _parseColumns(content: Record<string, unknown>): Column[] {
  const raw = content.columns
  if (!Array.isArray(raw)) return []
  return raw
    .filter((c): c is Column =>
      typeof c === 'object' && c !== null &&
      typeof (c as Column).key === 'string' &&
      typeof (c as Column).label === 'string')
    .map((c) => ({ key: c.key, label: c.label, type: c.type ?? 'text' }))
}

function _parseRows(content: Record<string, unknown>): Row[] {
  const raw = content.rows
  if (!Array.isArray(raw)) return []
  return raw.filter((r): r is Row => typeof r === 'object' && r !== null)
}

function _compareCell(a: unknown, b: unknown): number {
  if (a === b) return 0
  if (a === null || a === undefined) return -1
  if (b === null || b === undefined) return 1
  if (typeof a === 'number' && typeof b === 'number') return a - b
  return String(a).localeCompare(String(b))
}

function _renderCell(value: unknown): React.ReactNode {
  if (value === null || value === undefined) {
    return <span className="italic text-muted-foreground">NULL</span>
  }
  if (typeof value === 'boolean') return value ? 'true' : 'false'
  return String(value)
}

export default function TableStep({ step }: { step: LearnStep }) {
  const columns = useMemo(() => _parseColumns(step.content), [step.content])
  const rows = useMemo(() => _parseRows(step.content), [step.content])
  const [sortKey, setSortKey] = useState<string | null>(null)
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('asc')
  const title = typeof step.content.title === 'string' ? step.content.title : null

  const sortedRows = useMemo(() => {
    if (!sortKey) return rows
    const copy = [...rows]
    copy.sort((a, b) => {
      const cmp = _compareCell(a[sortKey], b[sortKey])
      return sortDir === 'asc' ? cmp : -cmp
    })
    return copy
  }, [rows, sortKey, sortDir])

  const toggleSort = (key: string) => {
    if (sortKey === key) {
      setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'))
    } else {
      setSortKey(key)
      setSortDir('asc')
    }
  }

  if (columns.length === 0) {
    return <p className="text-muted-foreground italic">Автор не задал колонки.</p>
  }

  return (
    <div className="space-y-3">
      {title && <p className="text-sm font-medium text-muted-foreground">{title}</p>}
      <div className="overflow-x-auto rounded-xl border border-border">
        <table className="min-w-full text-sm">
          <thead className="bg-muted/40">
            <tr>
              {columns.map((c) => {
                const active = sortKey === c.key
                return (
                  <th
                    key={c.key}
                    className={cn(
                      'text-left px-4 py-2.5 font-semibold select-none cursor-pointer',
                      c.type === 'number' && 'text-right',
                    )}
                    onClick={() => toggleSort(c.key)}
                  >
                    <span className="inline-flex items-center gap-1">
                      {c.label}
                      {active && (sortDir === 'asc'
                        ? <ChevronUp className="w-3 h-3" />
                        : <ChevronDown className="w-3 h-3" />)}
                    </span>
                  </th>
                )
              })}
            </tr>
          </thead>
          <tbody>
            {sortedRows.map((r, rIdx) => (
              <tr key={rIdx} className="border-t border-border hover:bg-muted/30">
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className={cn(
                      'px-4 py-2',
                      c.type === 'number' && 'text-right tabular-nums',
                    )}
                  >
                    {_renderCell(r[c.key])}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-muted-foreground">{sortedRows.length} строк</p>
    </div>
  )
}
