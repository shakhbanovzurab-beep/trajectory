import { useRef, useEffect, useState } from 'react'
import { Send, Pin, X } from 'lucide-react'
import type { ChatMsg } from './useLiveStream'

interface Props {
  messages: ChatMsg[]
  chatText: string
  onChatTextChange: (v: string) => void
  onSend: () => void
  pinnedMessage: ChatMsg | null
  isHost: boolean
  onPin: (msg: ChatMsg) => void
  slowMode: number
  ru: boolean
}

export default function LiveStreamChat({
  messages, chatText, onChatTextChange, onSend,
  pinnedMessage, isHost, onPin, slowMode, ru,
}: Props) {
  const endRef = useRef<HTMLDivElement>(null)
  const [cooldown, setCooldown] = useState(0)

  useEffect(() => { endRef.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages.length])

  useEffect(() => {
    if (cooldown <= 0) return
    const t = setTimeout(() => setCooldown(c => c - 1), 1000)
    return () => clearTimeout(t)
  }, [cooldown])

  const handleSend = () => {
    if (cooldown > 0 || !chatText.trim()) return
    onSend()
    if (slowMode > 0 && !isHost) setCooldown(slowMode)
  }

  return (
    <div className="flex flex-col h-full">
      {pinnedMessage && <PinnedBanner msg={pinnedMessage} />}

      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-1.5 min-h-0">
        {messages.length === 0 && (
          <p className="text-center text-xs text-muted-foreground py-6">
            {ru ? 'Нет сообщений' : 'No messages yet'}
          </p>
        )}
        {messages.map(msg => (
          <ChatBubble key={msg.id} msg={msg} isHost={isHost} onPin={onPin} />
        ))}
        <div ref={endRef} />
      </div>

      <div className="flex items-center gap-2 px-3 py-2 border-t">
        <input aria-label="Поле ввода"
          value={chatText}
          onChange={e => onChatTextChange(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend() } }}
          placeholder={cooldown > 0 ? `${cooldown}s` : (ru ? 'Сообщение...' : 'Message...')}
          disabled={cooldown > 0}
          className="flex-1 bg-muted rounded-lg px-3 py-2 text-sm outline-none disabled:opacity-50"
        />
        <button type="button"
          onClick={handleSend}
          disabled={cooldown > 0 || !chatText.trim()}
          className="size-8 flex items-center justify-center rounded-full bg-primary text-primary-foreground hover:bg-primary/90 disabled:opacity-40"
        >
          <Send className="size-4" />
        </button>
      </div>
    </div>
  )
}

function PinnedBanner({ msg }: { msg: ChatMsg }) {
  return (
    <div className="flex items-center gap-2 px-3 py-1.5 bg-primary/5 border-b text-xs">
      <Pin className="size-3 text-primary shrink-0" />
      <span className="font-medium text-primary">{msg.name}:</span>
      <span className="truncate text-muted-foreground">{msg.text}</span>
    </div>
  )
}

function ChatBubble({ msg, isHost, onPin }: {
  msg: ChatMsg; isHost: boolean; onPin: (m: ChatMsg) => void
}) {
  return (
    <div className="group flex gap-2">
      <div className="size-6 rounded-full bg-primary/10 flex items-center justify-center shrink-0 text-[10px] font-bold text-primary">
        {msg.name.charAt(0).toUpperCase()}
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-baseline gap-2">
          <span className="text-xs font-medium">{msg.name}</span>
          <span className="text-[10px] text-muted-foreground">{msg.time}</span>
          {isHost && (
            <button type="button"
              onClick={() => onPin(msg)}
              className="hidden group-hover:flex size-4 items-center justify-center text-muted-foreground hover:text-primary"
            >
              <Pin className="size-3" />
            </button>
          )}
        </div>
        <p className="text-sm break-words">{msg.text}</p>
      </div>
    </div>
  )
}
