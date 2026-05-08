import { useEffect, useState, useCallback, useRef } from 'react'
import { Send } from 'lucide-react'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { sideJobApi, SideJobChatInfo } from '@/src/lib/sideJobApi'
import { toast } from 'sonner'

interface ChannelMessage {
  id: number
  channel_id: number
  sender_id: string
  sender_name?: string | null
  text: string | null
  created_at: string
}

interface Props {
  jobId: string
  selfId: string | undefined
}

const POLL_MS = 5_000


function timeShort(iso: string): string {
  return new Date(iso).toLocaleString('ru', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })
}


function authHeaders(): HeadersInit {
  const token = localStorage.getItem('auth_token')
  return token
    ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
    : { 'Content-Type': 'application/json' }
}


async function listMessages(slug: string): Promise<ChannelMessage[]> {
  const r = await fetch(`/api/channels/${encodeURIComponent(slug)}/messages?limit=50`, {
    headers: authHeaders(),
  })
  if (!r.ok) return []
  const data = await r.json()
  if (Array.isArray(data)) return data as ChannelMessage[]
  return (data?.messages ?? []) as ChannelMessage[]
}


async function sendMessage(slug: string, text: string): Promise<void> {
  const r = await fetch(`/api/channels/${encodeURIComponent(slug)}/messages`, {
    method: 'POST',
    headers: authHeaders(),
    body: JSON.stringify({ text }),
  })
  if (!r.ok) throw new Error('Не удалось отправить')
}


function MessageRow({ msg, isSelf }: { msg: ChannelMessage; isSelf: boolean }) {
  return (
    <div className={`flex flex-col gap-0.5 ${isSelf ? 'items-end' : 'items-start'}`}>
      <div
        className={`max-w-[80%] px-3 py-2 rounded-lg text-sm whitespace-pre-wrap ${
          isSelf ? 'bg-primary text-primary-foreground' : 'bg-muted'
        }`}
      >
        {msg.text}
      </div>
      <span className="text-[10px] text-muted-foreground px-1">{timeShort(msg.created_at)}</span>
    </div>
  )
}


export default function SideJobChat({ jobId, selfId }: Props) {
  const [info, setInfo] = useState<SideJobChatInfo | null>(null)
  const [messages, setMessages] = useState<ChannelMessage[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    sideJobApi.getChat(jobId)
      .then(setInfo)
      .catch(e => toast.error(e instanceof Error ? e.message : 'Ошибка чата'))
  }, [jobId])

  const refresh = useCallback(async () => {
    if (!info) return
    setMessages(await listMessages(info.channel_slug))
  }, [info])

  useEffect(() => {
    if (!info) return
    refresh()
    const t = setInterval(refresh, POLL_MS)
    return () => clearInterval(t)
  }, [info, refresh])

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  const send = async () => {
    if (!info || !text.trim() || busy) return
    setBusy(true)
    try {
      await sendMessage(info.channel_slug, text.trim())
      setText('')
      await refresh()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка')
    } finally {
      setBusy(false)
    }
  }

  if (!info) {
    return (
      <div className="rounded-lg border flex flex-col h-[480px] animate-pulse">
        <div className="px-3 py-2 border-b h-9 bg-muted/30" />
        <div className="flex-1 bg-muted/10" />
        <div className="p-2 border-t h-12 bg-muted/30" />
      </div>
    )
  }

  return (
    <div className="rounded-lg border flex flex-col h-[600px]">
      <div className="px-3 py-2 border-b text-sm font-medium">{info.channel_name}</div>
      <div className="flex-1 overflow-y-auto p-3 space-y-2 bg-muted/10">
        {messages.length === 0 && (
          <p className="text-sm text-muted-foreground text-center py-8">Пока нет сообщений</p>
        )}
        {messages.map(m => <MessageRow key={m.id} msg={m} isSelf={m.sender_id === selfId} />)}
        <div ref={endRef} />
      </div>
      <div className="p-2 border-t flex items-center gap-2">
        <Input
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }}
          placeholder="Сообщение…"
          className="flex-1"
          disabled={busy}
        />
        <Button size="sm" onClick={send} disabled={busy || !text.trim()}>
          <Send className="w-4 h-4" />
        </Button>
      </div>
    </div>
  )
}
