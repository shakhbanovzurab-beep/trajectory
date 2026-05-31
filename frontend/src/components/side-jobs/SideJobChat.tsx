import { useEffect, useState, useCallback, useRef } from 'react'
import { Send, Paperclip, FileText, ShieldAlert, Loader2 } from 'lucide-react'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { sideJobApi, SideJobChatInfo, SideJobChatMessage } from '@/src/lib/sideJobApi'
import { toast } from 'sonner'

interface Props {
  jobId: string
  selfId: string | undefined
}

const POLL_MS = 5_000
const MAX_FILE_BYTES = 25 * 1024 * 1024


function timeShort(iso: string | null): string {
  if (!iso) return ''
  return new Date(iso).toLocaleString('ru', { hour: '2-digit', minute: '2-digit', day: '2-digit', month: '2-digit' })
}


function humanSize(bytes: number | null): string {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} Б`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} КБ`
  return `${(bytes / 1024 / 1024).toFixed(1)} МБ`
}


function Attachment({ msg }: { msg: SideJobChatMessage }) {
  if (!msg.file_url) return null
  const isImage = (msg.file_content_type ?? '').startsWith('image/')
  if (isImage) {
    return (
      <a href={msg.file_url} target="_blank" rel="noreferrer" className="block">
        <img src={msg.file_url} alt={msg.file_name ?? 'image'} className="max-h-48 rounded-md object-cover" />
      </a>
    )
  }
  return (
    <a
      href={msg.file_url}
      target="_blank"
      rel="noreferrer"
      className="flex items-center gap-2 rounded-md bg-background/60 px-2 py-1.5 text-xs hover:underline"
    >
      <FileText className="size-4 shrink-0" />
      <span className="truncate max-w-[180px]">{msg.file_name ?? 'файл'}</span>
      <span className="text-muted-foreground">{humanSize(msg.file_size)}</span>
    </a>
  )
}


function MessageRow({ msg, isSelf }: { msg: SideJobChatMessage; isSelf: boolean }) {
  return (
    <div className={`flex flex-col gap-0.5 ${isSelf ? 'items-end' : 'items-start'}`}>
      {!isSelf && msg.sender_name && (
        <span className="text-[10px] font-medium text-muted-foreground px-1">{msg.sender_name}</span>
      )}
      <div
        className={`max-w-[80%] px-3 py-2 rounded-lg text-sm whitespace-pre-wrap space-y-1.5 ${
          isSelf ? 'bg-primary text-primary-foreground' : 'bg-muted'
        }`}
      >
        <Attachment msg={msg} />
        {msg.text && <div>{msg.text}</div>}
      </div>
      <span className="text-[10px] text-muted-foreground px-1">{timeShort(msg.created_at)}</span>
    </div>
  )
}


function mergeMessages(prev: SideJobChatMessage[], incoming: SideJobChatMessage[]): SideJobChatMessage[] {
  if (incoming.length === 0) return prev
  const seen = new Set(prev.map(m => m.id))
  const fresh = incoming.filter(m => !seen.has(m.id))
  return fresh.length ? [...prev, ...fresh] : prev
}


export default function SideJobChat({ jobId, selfId }: Props) {
  const [info, setInfo] = useState<SideJobChatInfo | null>(null)
  const [messages, setMessages] = useState<SideJobChatMessage[]>([])
  const [text, setText] = useState('')
  const [busy, setBusy] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)
  const lastIdRef = useRef(0)

  useEffect(() => {
    sideJobApi.getChat(jobId)
      .then(setInfo)
      .catch(e => toast.error(e instanceof Error ? e.message : 'Ошибка чата'))
  }, [jobId])

  const refresh = useCallback(async () => {
    const incoming = await sideJobApi.listChatMessages(jobId, lastIdRef.current)
    if (incoming.length) lastIdRef.current = incoming[incoming.length - 1].id
    setMessages(prev => mergeMessages(prev, incoming))
  }, [jobId])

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
    if (!text.trim() || busy) return
    setBusy(true)
    try {
      await sideJobApi.sendChatMessage(jobId, text.trim())
      setText('')
      await refresh()
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка')
    } finally {
      setBusy(false)
    }
  }

  const onPickFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (fileRef.current) fileRef.current.value = ''
    if (!file || busy) return
    if (file.size > MAX_FILE_BYTES) {
      toast.error('Файл больше 25 МБ')
      return
    }
    setBusy(true)
    try {
      await sideJobApi.uploadChatFile(jobId, file, text.trim() || undefined)
      setText('')
      await refresh()
    } catch (err) {
      toast.error(err instanceof Error ? err.message : 'Не удалось загрузить файл')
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
      <div className="px-3 py-2 border-b text-sm font-medium flex items-center justify-between gap-2">
        <span className="truncate">{info.title}</span>
        {info.admin_present && (
          <span className="flex items-center gap-1 text-xs text-amber-600 shrink-0">
            <ShieldAlert className="size-3.5" /> Подключён арбитр
          </span>
        )}
      </div>
      <div className="flex-1 overflow-y-auto p-3 space-y-2 bg-muted/10">
        {messages.length === 0 && (
          <p className="text-sm text-muted-foreground text-center py-8">Пока нет сообщений. Переписка конфиденциальна.</p>
        )}
        {messages.map(m => <MessageRow key={m.id} msg={m} isSelf={m.sender_id === selfId} />)}
        <div ref={endRef} />
      </div>
      <div className="p-2 border-t flex items-center gap-2">
        <input ref={fileRef} type="file" className="hidden" onChange={onPickFile} aria-label="Прикрепить файл" tabIndex={-1} />
        <Button
          size="icon"
          variant="ghost"
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={busy}
          title="Прикрепить файл"
          aria-label="Прикрепить файл"
        >
          <Paperclip className="size-4" />
        </Button>
        <Input
          value={text}
          onChange={e => setText(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send() } }}
          placeholder="Сообщение…"
          className="flex-1"
          disabled={busy}
        />
        <Button size="sm" onClick={send} disabled={busy || !text.trim()}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
        </Button>
      </div>
    </div>
  )
}
