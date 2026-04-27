import {
  Plus, Play, StopCircle, RotateCcw, Wand2, ChevronUp,
  Hash, Download, Camera, History, Trash2,
} from 'lucide-react'
import { type KernelState } from './useKernel'
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/src/components/ui/dropdown-menu'

interface Snapshot { ts: number; label: string }

interface Props {
  state: KernelState
  collapsed: boolean
  showLineNumbers: boolean
  busy: boolean
  canInterrupt: boolean
  snapshots: Snapshot[]
  onAddCode: () => void
  onAddText: () => void
  onRunAll: () => void
  onInterrupt: () => void
  onRestart: () => void
  onToggleCollapse: () => void
  onToggleLineNumbers: () => void
  onExport: () => void
  onSnapshot: () => void
  onRestoreSnapshot: (index: number) => void
  onDeleteSnapshot: (index: number) => void
  onGenerate?: () => void
}

function _statusClass(state: KernelState): string {
  if (state.status === 'starting') return 'starting'
  if (state.status === 'busy') return 'busy'
  return state.ready ? 'idle' : 'offline'
}

function _statusLabel(state: KernelState): string {
  if (state.status === 'starting') return 'Запуск ядра'
  if (state.status === 'busy') return 'Выполняется'
  return state.ready ? 'Подключено' : 'Отключено'
}

function _formatSnapshotLabel(ts: number, label: string): string {
  const d = new Date(ts)
  const hh = String(d.getHours()).padStart(2, '0')
  const mm = String(d.getMinutes()).padStart(2, '0')
  return label ? `${hh}:${mm} · ${label}` : `${hh}:${mm}`
}

export default function NotebookToolbar({
  state, collapsed, showLineNumbers, busy, canInterrupt, snapshots,
  onAddCode, onAddText, onRunAll, onInterrupt, onRestart,
  onToggleCollapse, onToggleLineNumbers,
  onExport, onSnapshot, onRestoreSnapshot, onDeleteSnapshot, onGenerate,
}: Props) {
  return (
    <div className="nb-toolbar">
      {onGenerate && (
        <button type="button" className="nb-btn-tool nb-btn-generate" onClick={onGenerate}>
          <Wand2 className="nb-btn-icon" />
          <span>Генерировать</span>
        </button>
      )}
      <button type="button" className="nb-btn-tool" onClick={onAddCode}>
        <Plus className="nb-btn-icon" />
        <span>Код</span>
      </button>
      <button type="button" className="nb-btn-tool" onClick={onAddText}>
        <Plus className="nb-btn-icon" />
        <span>Текст</span>
      </button>
      <span className="nb-toolbar-divider" />
      <button type="button" className="nb-btn-tool" onClick={onRunAll} disabled={busy}>
        <Play className="nb-btn-icon" />
        <span>Выполнить все</span>
      </button>
      {busy && canInterrupt && (
        <button
          type="button"
          className="nb-btn-tool nb-btn-interrupt"
          onClick={onInterrupt}
          title="Прервать выполнение"
        >
          <StopCircle className="nb-btn-icon" />
          <span>Стоп</span>
        </button>
      )}
      <button
        type="button" className="nb-btn-tool"
        onClick={onRestart} title="Сбросить переменные ядра"
      >
        <RotateCcw className="nb-btn-icon" />
        <span>Рестарт</span>
      </button>
      <span className="nb-toolbar-divider" />
      <button
        type="button" className="nb-btn-tool"
        onClick={onToggleLineNumbers}
        title={showLineNumbers ? 'Скрыть номера строк (L)' : 'Показать номера строк (L)'}
      >
        <Hash className="nb-btn-icon" />
        <span>{showLineNumbers ? 'Без №' : '№'}</span>
      </button>
      <button type="button" className="nb-btn-tool" onClick={onExport} title="Экспорт .ipynb">
        <Download className="nb-btn-icon" />
      </button>
      <button
        type="button" className="nb-btn-tool"
        onClick={onSnapshot} title="Сделать снимок состояния"
      >
        <Camera className="nb-btn-icon" />
      </button>
      <DropdownMenu>
        <DropdownMenuTrigger asChild>
          <button
            type="button"
            className="nb-btn-tool"
            disabled={snapshots.length === 0}
            title="Снимки"
          >
            <History className="nb-btn-icon" />
            {snapshots.length > 0 && (
              <span className="nb-btn-count">{snapshots.length}</span>
            )}
          </button>
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="min-w-[260px]">
          {snapshots.length === 0 ? (
            <DropdownMenuItem disabled>Снимков нет</DropdownMenuItem>
          ) : snapshots.map((s, idx) => (
            <DropdownMenuItem
              key={`${s.ts}-${s.label}`}
              onSelect={(e) => { e.preventDefault(); onRestoreSnapshot(idx) }}
              className="flex items-center gap-2 pr-1"
            >
              <span className="flex-1 truncate">
                {_formatSnapshotLabel(s.ts, s.label)}
              </span>
              <button
                type="button"
                className="opacity-60 hover:opacity-100 hover:text-rose-500 p-1 rounded"
                onClick={(e) => {
                  e.stopPropagation()
                  e.preventDefault()
                  onDeleteSnapshot(idx)
                }}
                title="Удалить снимок"
              >
                <Trash2 className="w-3.5 h-3.5" />
              </button>
            </DropdownMenuItem>
          ))}
        </DropdownMenuContent>
      </DropdownMenu>
      <div className="nb-toolbar-right">
        <div className={`nb-kernel-status ${_statusClass(state)}`}>
          <span className="nb-status-dot" />
          <span>{_statusLabel(state)}</span>
        </div>
        <button
          type="button"
          className={`nb-toggle-all ${collapsed ? 'collapsed' : ''}`}
          title="Свернуть / Развернуть все ячейки"
          onClick={onToggleCollapse}
        >
          <ChevronUp />
        </button>
      </div>
    </div>
  )
}
