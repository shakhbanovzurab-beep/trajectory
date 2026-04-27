import { cn } from '@/src/lib/utils'
import MentionSpan from './MentionSpan'
import type { MessageMention } from '@/src/lib/api'

interface MessageBodyProps {
  text: string
  mentions?: MessageMention[]
  onTagClick?: (tag: string) => void
  className?: string
  currentUserId?: string | null
  isOwn?: boolean
}

type Segment =
  | { kind: 'text'; value: string; key: string }
  | { kind: 'tag'; value: string; key: string }
  | { kind: 'mention'; username: string; userId?: string; key: string }

const TOKEN_RE = /(#\w+|@\w+)/g

function buildSegments(text: string, mentions?: MessageMention[]): Segment[] {
  const mentionMap = new Map<string, string>()
  for (const m of mentions || []) mentionMap.set(m.username.toLowerCase(), m.user_id)

  const out: Segment[] = []
  const parts = text.split(TOKEN_RE)
  let pos = 0
  for (const part of parts) {
    if (!part) continue
    const key = `${pos}:${part}`
    if (part.startsWith('#') && part.length > 1) {
      out.push({ kind: 'tag', value: part, key })
    } else if (part.startsWith('@') && part.length > 1) {
      const username = part.slice(1)
      out.push({ kind: 'mention', username, userId: mentionMap.get(username.toLowerCase()), key })
    } else {
      out.push({ kind: 'text', value: part, key })
    }
    pos += part.length
  }
  return out
}

function TagChip({ value, onTagClick }: { value: string; onTagClick?: (tag: string) => void }) {
  const tag = value.slice(1)
  return (
    <span
      role="button"
      tabIndex={0}
      onClick={() => onTagClick?.(tag)}
      onKeyDown={(e) => { if (e.key === 'Enter') onTagClick?.(tag) }}
      className={cn(
        'inline-flex items-center px-1.5 py-0.5 rounded-md text-[11px] font-semibold',
        'bg-violet-600 text-white ring-1 ring-violet-800/30 transition-colors',
        onTagClick ? 'cursor-pointer hover:bg-violet-700' : 'cursor-default',
      )}
    >
      {value}
    </span>
  )
}

export default function MessageBody({
  text, mentions, onTagClick, className, currentUserId,
}: MessageBodyProps) {
  const segments = buildSegments(text, mentions)
  return (
    <span className={cn('text-sm leading-relaxed break-words', className)}>
      {segments.map((seg) => {
        if (seg.kind === 'tag') {
          return <TagChip key={seg.key} value={seg.value} onTagClick={onTagClick} />
        }
        if (seg.kind === 'mention') {
          return (
            <MentionSpan
              key={seg.key}
              username={seg.username}
              userId={seg.userId}
              isSelf={!!seg.userId && seg.userId === currentUserId}
            />
          )
        }
        return <span key={seg.key}>{seg.value}</span>
      })}
    </span>
  )
}
