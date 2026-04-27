import { Textarea } from '@/src/components/ui/textarea'
import { Input } from '@/src/components/ui/input'
import { Button } from '@/src/components/ui/button'
import { Plus, Trash2 } from 'lucide-react'
import InlineCodeEditor from '@/src/components/learn/InlineCodeEditor'
import type {
  SqlContent, SqlExpected,
} from '@/src/components/learn/author/stepRegistry'

interface Props {
  value: SqlContent
  onChange: (value: SqlContent) => void
}

function _expected(v: SqlContent): SqlExpected {
  return v.expected ?? { columns: [], rows: [], ordered: false }
}

export default function SqlContentEditor({ value, onChange }: Props) {
  const exp = _expected(value)
  const setExp = (patch: Partial<SqlExpected>) =>
    onChange({ ...value, expected: { ...exp, ...patch } })

  const addColumn = () => setExp({ columns: [...(exp.columns ?? []), 'col'] })
  const updateColumn = (idx: number, name: string) => {
    const cols = [...(exp.columns ?? [])]
    cols[idx] = name
    setExp({ columns: cols })
  }
  const removeColumn = (idx: number) => {
    setExp({
      columns: (exp.columns ?? []).filter((_, i) => i !== idx),
      rows: (exp.rows ?? []).map((r) => r.filter((_, i) => i !== idx)),
    })
  }

  const addRow = () => setExp({
    rows: [...(exp.rows ?? []), (exp.columns ?? []).map(() => '')],
  })
  const removeRow = (idx: number) => setExp({
    rows: (exp.rows ?? []).filter((_, i) => i !== idx),
  })
  const updateCell = (rIdx: number, cIdx: number, raw: string) => {
    const rows = (exp.rows ?? []).map((r) => [...r])
    rows[rIdx][cIdx] = raw
    setExp({ rows })
  }

  return (
    <div className="space-y-4">
      <div className="space-y-1">
        <p className="text-xs font-medium text-muted-foreground">Стартовый запрос</p>
        <div className="rounded-md border border-border overflow-hidden">
          <InlineCodeEditor
            value={value.starter_query}
            onChange={(v) => onChange({ ...value, starter_query: v })}
            language="sql"
            height="200px"
            showLineNumbers
          />
        </div>
      </div>
      <label className="block space-y-1">
        <span className="text-xs font-medium text-muted-foreground">Подсказка</span>
        <Textarea
          rows={2}
          value={value.hint ?? ''}
          onChange={(e) => onChange({ ...value, hint: e.target.value })}
        />
      </label>
      <details className="rounded-md border border-border bg-muted/30 px-3 py-2">
        <summary className="cursor-pointer text-sm font-medium">
          Эталонный результат (для «Проверить»)
        </summary>
        <div className="mt-3 space-y-3">
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={Boolean(exp.ordered)}
              onChange={(e) => setExp({ ordered: e.target.checked })}
            />
            Учитывать порядок строк
          </label>
          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">Колонки</p>
            {(exp.columns ?? []).map((col, idx) => (
              <div key={`col-${col}`} className="flex gap-2">
                <Input
                  value={col}
                  onChange={(e) => updateColumn(idx, e.target.value)}
                  placeholder="имя колонки"
                />
                <Button
                  size="sm" variant="ghost"
                  className="text-rose-500"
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
          <div className="space-y-1">
            <p className="text-xs font-medium text-muted-foreground">Строки</p>
            <div className="overflow-x-auto rounded-md border border-border">
              <table className="min-w-full text-sm">
                <thead className="bg-muted/40">
                  <tr>
                    {(exp.columns ?? []).map((c) => (
                      <th key={`h-${c}`} className="text-left px-3 py-2 font-semibold">{c}</th>
                    ))}
                    <th className="w-8"></th>
                  </tr>
                </thead>
                <tbody>
                  {(exp.rows ?? []).map((row) => (
                    <tr
                      key={`srow-${String(row[0] ?? '')}-${String(row[1] ?? '')}-${JSON.stringify(row).slice(0, 40)}`}
                      className="border-t border-border"
                    >
                      {row.map((cell, cIdx) => {
                        const rIdx = (exp.rows ?? []).indexOf(row)
                        return (
                        <td
                          key={`cell-${(exp.columns ?? [])[cIdx] ?? cIdx}`}
                          className="px-2 py-1"
                        >
                          <input
                            value={String(cell ?? '')}
                            onChange={(e) => updateCell(rIdx, cIdx, e.target.value)}
                            className="w-full bg-transparent outline-none
                              focus:bg-muted/30 rounded px-1 py-0.5 text-xs font-mono"
                          />
                        </td>)
                      })}
                      <td className="px-1">
                        <Button
                          size="sm" variant="ghost"
                          className="h-6 w-6 p-0 text-rose-500"
                          onClick={() => removeRow((exp.rows ?? []).indexOf(row))}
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
      </details>
    </div>
  )
}
