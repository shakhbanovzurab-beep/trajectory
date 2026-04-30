import { CardLogEntry } from '@/src/lib/sideJobApi'

interface Props {
  entries: CardLogEntry[]
}

const ACTION_LABELS: Record<string, string> = {
  created: 'Карточка создана',
  updated: 'Карточка обновлена',
  moved: 'Перемещена',
  file_added: 'Файл добавлен',
}

export default function Timeline({ entries }: Props) {
  if (!entries.length) {
    return <p className="text-xs text-muted-foreground">История пуста</p>
  }

  return (
    <ol className="space-y-2">
      {entries.map(e => (
        <li key={e.id} className="flex gap-2 text-xs text-muted-foreground">
          <span className="shrink-0">{new Date(e.created_at).toLocaleString('ru')}</span>
          <span>{ACTION_LABELS[e.action] ?? e.action}</span>
          {e.meta.column && <span className="text-foreground">→ {String(e.meta.column)}</span>}
        </li>
      ))}
    </ol>
  )
}
