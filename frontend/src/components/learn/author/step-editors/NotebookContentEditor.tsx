import { Button } from '@/src/components/ui/button'
import { Plus, Trash2, Code2, Type } from 'lucide-react'
import InlineCodeEditor from '@/src/components/learn/InlineCodeEditor'
import ChipInput from './ChipInput'
import DraggableList, {
  DragHandle,
} from '@/src/components/learn/author/DraggableList'
import type {
  NotebookCell, NotebookContent,
} from '@/src/components/learn/author/stepRegistry'

function _makeCell(type: NotebookCell['type']): NotebookCell & { id: string } {
  return {
    id: `c-${Math.random().toString(36).slice(2, 8)}`,
    type, source: '',
  }
}

interface Props {
  value: NotebookContent
  onChange: (value: NotebookContent) => void
}

interface CellWithId extends NotebookCell { id: string }

function _withIds(cells: NotebookCell[]): CellWithId[] {
  return cells.map((c, i) => ({ ...c, id: `c-${i}` }))
}

export default function NotebookContentEditor({ value, onChange }: Props) {
  const cellsWithId = _withIds(value.cells)

  const updateCell = (idx: number, patch: Partial<NotebookCell>) => {
    onChange({
      ...value,
      cells: value.cells.map((c, i) => (i === idx ? { ...c, ...patch } : c)),
    })
  }

  const addCell = (type: NotebookCell['type']) => {
    const fresh = _makeCell(type)
    const { id: _skip, ...rest } = fresh
    onChange({ ...value, cells: [...value.cells, rest] })
  }

  const removeCell = (idx: number) => {
    onChange({ ...value, cells: value.cells.filter((_, i) => i !== idx) })
  }

  const reorder = (ids: Array<string | number>) => {
    const byId = new Map(cellsWithId.map((c) => [c.id, c]))
    const next = ids
      .map((id) => byId.get(String(id)))
      .filter((c): c is CellWithId => c !== undefined)
      .map(({ id: _skip, ...rest }) => rest)
    onChange({ ...value, cells: next })
  }

  return (
    <div className="space-y-4">
      <ChipInput
        label="Пакеты (numpy, pandas, matplotlib)"
        values={value.packages}
        onChange={(packages) => onChange({ ...value, packages })}
      />
      <div className="space-y-2">
        <p className="text-xs font-medium text-muted-foreground">Ячейки</p>
        <DraggableList
          items={cellsWithId}
          onReorder={reorder}
          render={(cell, idx, handle) => (
            <div className="rounded-md border border-border bg-card/50 p-3 mb-2 space-y-2">
              <div className="flex items-center gap-2">
                <DragHandle
                  onDragStart={handle.onDragStart}
                  onDragEnd={handle.onDragEnd}
                />
                <span className="text-xs font-medium uppercase tracking-wider
                  text-muted-foreground flex items-center gap-1">
                  {cell.type === 'code'
                    ? <><Code2 className="w-3 h-3" /> Код</>
                    : <><Type className="w-3 h-3" /> Markdown</>}
                </span>
                <Button
                  size="sm" variant="ghost"
                  onClick={() => updateCell(
                    idx, { type: cell.type === 'code' ? 'markdown' : 'code' },
                  )}
                >
                  Сменить на {cell.type === 'code' ? 'markdown' : 'код'}
                </Button>
                <Button
                  size="sm" variant="ghost"
                  className="ml-auto text-rose-500"
                  onClick={() => removeCell(idx)}
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </Button>
              </div>
              <div className="rounded-md border border-border overflow-hidden">
                <InlineCodeEditor
                  value={cell.source}
                  onChange={(v) => updateCell(idx, { source: v })}
                  language={cell.type === 'code' ? 'python' : 'markdown'}
                  height="auto"
                  minimal
                />
              </div>
              {cell.type === 'code' && (
                <label className="block space-y-1">
                  <span className="text-xs font-medium text-muted-foreground">
                    Эталонный stdout (опц., для автопроверки)
                  </span>
                  <input
                    value={cell.expected_output ?? ''}
                    onChange={(e) => updateCell(
                      idx, { expected_output: e.target.value },
                    )}
                    className="w-full h-8 rounded-md border border-border bg-background
                      px-2 text-xs font-mono"
                    placeholder="что должен вывести print"
                  />
                </label>
              )}
            </div>
          )}
        />
        <div className="flex gap-2">
          <Button variant="outline" size="sm" onClick={() => addCell('code')}>
            <Plus className="w-3.5 h-3.5 mr-1" /> Код
          </Button>
          <Button variant="outline" size="sm" onClick={() => addCell('markdown')}>
            <Plus className="w-3.5 h-3.5 mr-1" /> Markdown
          </Button>
        </div>
      </div>
    </div>
  )
}
