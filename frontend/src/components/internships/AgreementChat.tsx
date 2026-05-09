import { useEffect, useRef, useState } from 'react'
import { Send } from 'lucide-react'
import { toast } from 'sonner'
import { Button } from '@/src/components/ui/button'
import { Textarea } from '@/src/components/ui/textarea'
import { internshipsApi, InternshipMessage } from '@/src/lib/internshipsApi'
import { useAppStore } from '@/src/lib/store'
import { useTr } from '@/src/lib/internshipsT'

interface Props {
  agreementId: string
  active: boolean
}

const POLL_INTERVAL_MS = 5000

export default function AgreementChat({ agreementId, active }: Props) {
  const t = useTr()
  const meId = useAppStore((s) => s.user?.id)
  const [messages, setMessages] = useState<InternshipMessage[]>([])
  const [draft, setDraft] = useState('')
  const [sending, setSending] = useState(false)
  const scrollRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    if (!active) return
    let alive = true
    const load = () =>
      internshipsApi
        .listMessages(agreementId)
        .then((items) => alive && setMessages(items))
        .catch(() => {})
    load()
    const id = window.setInterval(load, POLL_INTERVAL_MS)
    return () => {
      alive = false
      window.clearInterval(id)
    }
  }, [agreementId, active])

  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight })
  }, [messages.length])

  async function send() {
    const text = draft.trim()
    if (!text) return
    setSending(true)
    try {
      const msg = await internshipsApi.postMessage(agreementId, text)
      setMessages((prev) => [...prev, msg])
      setDraft('')
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Error')
    } finally {
      setSending(false)
    }
  }

  if (!active) {
    return (
      <p className="text-sm text-muted-foreground">
        {t('chat_locked')}
      </p>
    )
  }

  return (
    <div className="rounded-lg border bg-card flex flex-col h-[480px]">
      <div
        ref={scrollRef}
        className="flex-1 overflow-y-auto p-3 space-y-2"
      >
        {messages.length === 0 && (
          <p className="text-sm text-muted-foreground text-center py-8">
            {t('chat_empty')}
          </p>
        )}
        {messages.map((m) => (
          <Bubble key={m.id} message={m} mine={m.author_id === meId} />
        ))}
      </div>
      <div className="border-t p-2 flex items-end gap-2">
        <Textarea
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !e.shiftKey) {
              e.preventDefault()
              send()
            }
          }}
          placeholder={t('chat_placeholder')}
          rows={1}
          className="resize-none min-h-9"
        />
        <Button size="icon" onClick={send} disabled={sending || !draft.trim()}>
          <Send className="w-4 h-4" />
        </Button>
      </div>
    </div>
  )
}

function Bubble({ message, mine }: { message: InternshipMessage; mine: boolean }) {
  const time = new Date(message.created_at).toLocaleTimeString([], {
    hour: '2-digit',
    minute: '2-digit',
  })
  return (
    <div className={`flex ${mine ? 'justify-end' : 'justify-start'}`}>
      <div
        className={`max-w-[70%] rounded-2xl px-3 py-2 text-sm whitespace-pre-line ${
          mine
            ? 'bg-primary text-primary-foreground rounded-br-sm'
            : 'bg-muted rounded-bl-sm'
        }`}
      >
        <p>{message.body}</p>
        <p className={`text-[10px] mt-1 ${mine ? 'opacity-70' : 'text-muted-foreground'}`}>
          {time}
        </p>
      </div>
    </div>
  )
}
