import { useEffect, useRef, useState } from 'react'
import { cn } from '@/src/lib/utils'
import { api, type ChannelMemberSuggestion } from '@/src/lib/api'

interface MentionInputProps {
  value: string
  onChange: (value: string) => void
  onKeyDown?: (e: React.KeyboardEvent<HTMLTextAreaElement>) => void
  slug: string | null
  placeholder?: string
  className?: string
  rows?: number
  disabled?: boolean
  ref?: React.Ref<HTMLTextAreaElement>
}

interface TriggerState {
  start: number
  query: string
}

function findActiveTrigger(text: string, caret: number): TriggerState | null {
  if (caret <= 0) return null
  let i = caret - 1
  const valid = /[A-Za-z0-9_]/
  while (i >= 0 && valid.test(text[i])) i--
  if (i < 0 || text[i] !== '@') return null
  if (i > 0 && !/\s/.test(text[i - 1])) return null
  const query = text.slice(i + 1, caret)
  if (query.length > 30) return null
  return { start: i, query }
}

function MentionInput({ value, onChange, onKeyDown, slug, placeholder, className, rows, disabled, ref }: MentionInputProps) {
  const localRef = useRef<HTMLTextAreaElement | null>(null)
  const [trigger, setTrigger] = useState<TriggerState | null>(null)
  const [panel, setPanel] = useState<{ suggestions: ChannelMemberSuggestion[]; highlight: number }>({ suggestions: [], highlight: 0 })
  const { suggestions, highlight } = panel
  const setHighlight = (updater: (h: number) => number) =>
    setPanel((p) => ({ ...p, highlight: updater(p.highlight) }))
  const clearPanel = () => setPanel({ suggestions: [], highlight: 0 })

  useEffect(() => {
    if (!trigger || !slug) {
      // react-doctor-disable-next-line react-doctor/no-adjust-state-on-prop-change
      clearPanel()
      return
    }
    const handle = setTimeout(() => {
      if (!trigger.query) {
        clearPanel()
        return
      }
      api.searchChannelMembers(slug, trigger.query)
        .then((list) => setPanel({ suggestions: list, highlight: 0 }))
        .catch(() => clearPanel())
    }, 150)
    return () => clearTimeout(handle)
  }, [trigger, slug])

  const setTextAreaRef = (el: HTMLTextAreaElement | null) => {
    localRef.current = el
    if (typeof ref === 'function') ref(el)
    else if (ref) (ref as React.MutableRefObject<HTMLTextAreaElement | null>).current = el
  }

  const updateMentionText = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    const next = e.target.value
    onChange(next)
    const caret = e.target.selectionStart ?? next.length
    setTrigger(findActiveTrigger(next, caret))
  }

  const handleSelect = () => {
    const el = localRef.current
    if (!el) return
    setTrigger(findActiveTrigger(el.value, el.selectionStart ?? el.value.length))
  }

  const insertMention = (suggestion: ChannelMemberSuggestion) => {
    if (!trigger || !localRef.current) return
    const el = localRef.current
    const caret = el.selectionStart ?? value.length
    const before = value.slice(0, trigger.start)
    const after = value.slice(caret)
    const inserted = `@${suggestion.username} `
    const next = before + inserted + after
    onChange(next)
    setTrigger(null)
    clearPanel()
    queueMicrotask(() => {
      if (!localRef.current) return
      const pos = (before + inserted).length
      localRef.current.focus()
      localRef.current.setSelectionRange(pos, pos)
    })
  }

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (trigger && suggestions.length > 0) {
      if (e.key === 'ArrowDown') { e.preventDefault(); setHighlight((h) => (h + 1) % suggestions.length); return }
      if (e.key === 'ArrowUp') { e.preventDefault(); setHighlight((h) => (h - 1 + suggestions.length) % suggestions.length); return }
      if (e.key === 'Enter' || e.key === 'Tab') {
        e.preventDefault()
        insertMention(suggestions[highlight])
        return
      }
      if (e.key === 'Escape') { e.preventDefault(); setTrigger(null); clearPanel(); return }
    }
    onKeyDown?.(e)
  }

  const showPopup = trigger && suggestions.length > 0
  return (
    <div className="relative w-full">
      <textarea aria-label="Поле ввода"
        ref={setTextAreaRef}
        value={value}
        onChange={updateMentionText}
        onSelect={handleSelect}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        rows={rows}
        disabled={disabled}
        className={className}
      />
      {showPopup && (
        <ul
          className={cn(
            'absolute bottom-full left-0 mb-2 w-64 max-h-64 overflow-y-auto z-40',
            'bg-popover border rounded-lg shadow-lg py-1 text-sm',
          )}
        >
          {suggestions.map((s, idx) => (
            <li key={s.user_id}>
              <button
                type="button"
                onMouseEnter={() => setPanel((p) => ({ ...p, highlight: idx }))}
                onClick={() => insertMention(s)}
                className={cn(
                  'w-full flex items-center gap-2 px-3 py-2 text-left transition-colors',
                  idx === highlight ? 'bg-accent' : 'hover:bg-accent',
                )}
              >
                <span className="size-6 rounded-full bg-muted flex items-center justify-center text-xs overflow-hidden shrink-0">
                  {s.avatar_url ? <img src={s.avatar_url} alt="" className="size-full object-cover" /> : s.name?.[0] || '?'}
                </span>
                <span className="flex-1 min-w-0">
                  <span className="block font-medium truncate">@{s.username}</span>
                  <span className="block text-xs text-muted-foreground truncate">{s.name}</span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

export default MentionInput
