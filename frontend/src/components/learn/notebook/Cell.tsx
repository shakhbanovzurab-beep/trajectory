import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import {
  Play, StopCircle, Loader2, Trash2, ChevronUp, ChevronDown,
  Code2, Type, Eye, EyeOff, Sparkles, CheckCircle2, XCircle, GripVertical,
} from 'lucide-react'
import InlineCodeEditor from '@/src/components/learn/InlineCodeEditor'
import type { RichRunResult } from '@/src/lib/pyodide'
import { SafeHtml } from '@/src/components/ui/safe-html'

export type CellType = 'code' | 'markdown'

export type GradeStatus = 'passed' | 'failed' | null

export interface CellModel {
  id: string
  type: CellType
  source: string
  executionCount: number | null
  running: boolean
  output: RichRunResult | null
  editingMarkdown: boolean
  lastDurationMs: number | null
  outputCollapsed: boolean
  expectedOutput: string | null
  gradeStatus: GradeStatus
}

interface Props {
  cell: CellModel
  index: number
  total: number
  selected: boolean
  showLineNumbers: boolean
  dragTargetBefore: boolean
  dragTargetAfter: boolean
  onSelect: () => void
  onChangeSource: (value: string) => void
  onRun: () => void
  onRunAndAdvance: () => void
  onInterrupt?: () => void
  onDelete: () => void
  onMoveUp: () => void
  onMoveDown: () => void
  onSetType: (type: CellType) => void
  onToggleMarkdownEdit: () => void
  onToggleOutput: () => void
  onExplainError?: (error: string) => void
  onDragStartCell: () => void
  onDragOverCell: (position: 'before' | 'after') => void
  onDropCell: () => void
  onDragEndCell: () => void
}

function _execLabel(cell: CellModel): string {
  if (cell.type !== 'code') return ''
  if (cell.running) return 'In [*]:'
  return cell.executionCount ? `In [${cell.executionCount}]:` : 'In [ ]:'
}

function _formatMs(ms: number | null): string | null {
  if (ms === null) return null
  if (ms < 1000) return `${ms} ms`
  return `${(ms / 1000).toFixed(2)} s`
}

function GradeStrip({ status }: { status: GradeStatus }) {
  if (status === null) return null
  if (status === 'passed') {
    return (
      <div className="nb-grade nb-grade-ok">
        <CheckCircle2 className="w-3.5 h-3.5" />
        Эталон совпал
      </div>
    )
  }
  return (
    <div className="nb-grade nb-grade-fail">
      <XCircle className="w-3.5 h-3.5" />
      Результат не совпадает с эталоном
    </div>
  )
}

function CodeOutput({
  output, onExplainError,
}: {
  output: RichRunResult
  onExplainError?: (err: string) => void
}) {
  const hasAny = output.stdout || output.error ||
    output.images.length > 0 || output.html || output.reprText
  if (!hasAny) return null
  return (
    <div className="nb-cell-output">
      {output.stdout && <pre className="nb-out-stream">{output.stdout}</pre>}
      {output.reprText && !output.html && (
        <pre className="nb-out-stream">{output.reprText}</pre>
      )}
      {output.html && <SafeHtml html={output.html} />}
      {output.images.map((img) => (
        <img key={img.slice(0, 48)} src={`data:image/png;base64,${img}`} alt="plot" />
      ))}
      {output.error && (
        <div className="nb-error-block">
          <pre className="nb-out-stderr">{output.error}</pre>
          {onExplainError && (
            <button
              type="button"
              className="nb-explain-btn"
              onClick={() => onExplainError(output.error ?? '')}
            >
              <Sparkles className="w-3 h-3" />
              Объяснить ошибку
            </button>
          )}
        </div>
      )}
    </div>
  )
}

export default function Cell({
  cell, index, total, selected, showLineNumbers,
  dragTargetBefore, dragTargetAfter,
  onSelect, onChangeSource, onRun, onRunAndAdvance, onInterrupt,
  onDelete, onMoveUp, onMoveDown,
  onSetType, onToggleMarkdownEdit, onToggleOutput, onExplainError,
  onDragStartCell, onDragOverCell, onDropCell, onDragEndCell,
}: Props) {
  const showRendered = cell.type === 'markdown' && !cell.editingMarkdown &&
    cell.source.trim().length > 0
  const hasOutput = cell.type === 'code' && cell.output !== null

  const onDragOverEvt = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault()
    const rect = e.currentTarget.getBoundingClientRect()
    const position = (e.clientY - rect.top) < rect.height / 2 ? 'before' : 'after'
    onDragOverCell(position)
  }

  return (
    <div
      className={`nb-cell ${selected ? 'active' : ''}
        ${dragTargetBefore ? 'drop-before' : ''}
        ${dragTargetAfter ? 'drop-after' : ''}`}
      role="listitem"
      aria-label={`Cell ${index + 1}`}
      onFocus={onSelect}
      onDragOver={onDragOverEvt}
      onDrop={(e) => { e.preventDefault(); onDropCell() }}
    >
      <div className="nb-cell-wrapper">
        <div className="nb-cell-inner">
          <div
            className="nb-run-container"
            draggable
            onDragStart={(e) => {
              e.dataTransfer.effectAllowed = 'move'
              onDragStartCell()
            }}
            onDragEnd={onDragEndCell}
            title="Тащи для перестановки"
          >
            <GripVertical className="nb-grip" />
            <button
              type="button" className="nb-run-btn"
              onClick={cell.running && onInterrupt ? onInterrupt : onRun}
              title={cell.running
                ? 'Остановить (Interrupt)'
                : cell.type === 'code' ? 'Выполнить (Shift+Enter)' : 'Рендер'}
            >
              {cell.running
                ? (onInterrupt
                    ? <StopCircle />
                    : <Loader2 className="animate-spin" />)
                : <Play />}
            </button>
            <div className="nb-exec-count">{_execLabel(cell)}</div>
            {_formatMs(cell.lastDurationMs) && (
              <div className="nb-exec-time">{_formatMs(cell.lastDurationMs)}</div>
            )}
          </div>
          <div className="nb-cell-main" onClick={onSelect} role="presentation">
            <div className="nb-cell-header">
              {hasOutput && (
                <button
                  type="button" onClick={onToggleOutput}
                  title={cell.outputCollapsed ? 'Показать вывод' : 'Скрыть вывод'}
                >
                  {cell.outputCollapsed ? <Eye /> : <EyeOff />}
                </button>
              )}
              <button
                type="button"
                onClick={() => onSetType(cell.type === 'code' ? 'markdown' : 'code')}
                title={cell.type === 'code' ? 'В текст (M)' : 'В код (Y)'}
              >
                {cell.type === 'code' ? <Type /> : <Code2 />}
              </button>
              <button
                type="button" onClick={onMoveUp}
                disabled={index === 0}
                title="Выше"
              >
                <ChevronUp />
              </button>
              <button
                type="button" onClick={onMoveDown}
                disabled={index === total - 1}
                title="Ниже"
              >
                <ChevronDown />
              </button>
              <button
                type="button" className="nb-danger"
                onClick={onDelete} title="Удалить (DD)"
              >
                <Trash2 />
              </button>
            </div>

            {showRendered ? (
              <button
                type="button"
                className="nb-markdown-rendered text-left w-full block bg-transparent"
                onDoubleClick={onToggleMarkdownEdit}
              >
                <ReactMarkdown
                  remarkPlugins={[remarkGfm, remarkMath]}
                  rehypePlugins={[rehypeKatex]}
                >
                  {cell.source}
                </ReactMarkdown>
              </button>
            ) : (
              <div className="nb-cell-editor">
                <InlineCodeEditor
                  value={cell.source}
                  onChange={onChangeSource}
                  language={cell.type === 'code' ? 'python' : 'markdown'}
                  height="auto"
                  minimal
                  showLineNumbers={showLineNumbers && cell.type === 'code'}
                  onShiftEnter={onRunAndAdvance}
                  onCtrlEnter={onRun}
                  onFocus={onSelect}
                />
              </div>
            )}

            {cell.type === 'code' && cell.output && !cell.outputCollapsed && (
              <CodeOutput output={cell.output} onExplainError={onExplainError} />
            )}
            {cell.type === 'code' && cell.output && cell.outputCollapsed && (
              <button
                type="button"
                className="nb-output-collapsed-hint"
                onClick={onToggleOutput}
              >
                Вывод скрыт — показать
              </button>
            )}
            <GradeStrip status={cell.gradeStatus} />
          </div>
        </div>
      </div>
    </div>
  )
}
