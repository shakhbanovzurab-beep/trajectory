import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { Plus, Trash2 } from 'lucide-react'
import type {
  TableColumn, TableContent,
} from '@/src/components/learn/author/stepRegistry'

interface Props {
  value: TableContent
  onChange: (value: TableContent) => void
}

export default function TableContentEditor({ value, onChange }: Props) {
  const updateColumn = (idx: number, patch: Partial<TableColumn>) => {
    onChange({
      ...value,
      columns: value.columns.map((c, i) => (i === idx ? { ...c, ...patch } : c)),
    })
  }

  const addColumn = () => {
    const newKey = `col${value.columns.length + 1}`
    onChange({
      ...value,
      columns: [...value.columns, { key: newKey, label: newKey, type: 'text' }],
    })
  }

  const removeColumn = (idx: number) => {
    const key = value.columns[idx].key
    onChange({
      ...value,
      columns: value.columns.filter((_, i) => i !== idx),
      rows: value.rows.map((r) => {
        const next = { ...r }
        delete next[key]
        return next
      }),
    })
  }

  const updateCell = (rowIdx: number, key: string, raw: string) => {
    onChange({
      ...value,
      rows: value.rows.map((r, i) => (i === rowIdx ? { ...r, [key]: raw } : r)),
    })
  }

  const addRow = () => {
    const blank: Record<string, unknown> = {}
    for (const c of value.columns) blank[c.key] = ''
    onChange({ ...value, rows: [...value.rows, blank] })
  }

  const removeRow = (idx: number) => {
    onChange({ ...value, rows: value.rows.filter((_, i) => i !== idx) })
  }

  return (
    <div className="space-y-4">
      <label className="block space-y-1">
        <span className="text-xs font-medium text-muted-foreground">
          Название (опционально)
        </span>
        <Input
          value={value.title ?? ''}
          onChange={(e) => onChange({ ...value, title: e.target.value })}
          placeholder="Матрица событий пользователей"
        />
      </label>

      <div className="space-y-2">
        <p className="text-xs font-medium text-muted-foreground">Колонки</p>
        {value.columns.map((c, idx) => (
          <div key={c.key} className="grid grid-cols-[1fr_1fr_140px_auto] gap-2">
            <Input
              value={c.key}
              onChange={(e) => updateColumn(idx, { key: e.target.value })}
              placeholder="ключ"
            />
            <Input
              value={c.label}
              onChange={(e) => updateColumn(idx, { label: e.target.value })}
              placeholder="Заголовок"
            />
            <select
              value={c.type ?? 'text'}
              onChange={(e) => updateColumn(idx, {
                type: e.target.value as TableColumn['type'],
              })}
              className="h-9 rounded-md border border-border bg-background px-2 text-sm"
            >
              <option value="text">текст</option>
              <option value="number">число</option>
              <option value="date">дата</option>
            </select>
            <Button
              size="sm" variant="ghost"
              className="text-rose-500 hover:text-rose-600"
              onClick={() => removeColumn(idx)}
            >
              <Trash2 className="w-3.5 h-3.5" />
            </Button>
          </div>
        ))}
        <Button variant="outline" size="sm" onClick={addColumn}>
          <Plus className="w-3.5 h-3.5 mr-1" /> Колонка
        </Button>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-medium text-muted-foreground">Строки</p>
        <div className="overflow-x-auto rounded-md border border-border">
          <table className="min-w-full text-sm">
            <thead className="bg-muted/40">
              <tr>
                {value.columns.map((c) => (
                  <th key={c.key} className="text-left px-3 py-2 font-semibold">
                    {c.label || c.key}
                  </th>
                ))}
                <th className="w-8"></th>
              </tr>
            </thead>
            <tbody>
              {value.rows.map((r, rIdx) => (
                <tr key={`row-${rIdx}`} className="border-t border-border">
                  {value.columns.map((c) => (
                    <td key={c.key} className="px-2 py-1">
                      <input
                        value={String(r[c.key] ?? '')}
                        onChange={(e) => updateCell(rIdx, c.key, e.target.value)}
                        className="w-full bg-transparent outline-none focus:bg-muted/30
                          rounded px-1 py-0.5 text-xs font-mono"
                      />
                    </td>
                  ))}
                  <td className="px-1">
                    <Button
                      size="sm" variant="ghost"
                      className="h-6 w-6 p-0 text-rose-500 hover:text-rose-600"
                      onClick={() => removeRow(rIdx)}
                    >
                      <Trash2 className="w-3 h-3" />
                    </Button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Button variant="outline" size="sm" onClick={addRow}>
          <Plus className="w-3.5 h-3.5 mr-1" /> Строка
        </Button>
      </div>
    </div>
  )
}
