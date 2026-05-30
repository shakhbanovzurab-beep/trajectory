import { useState, useRef, useEffect, useCallback } from 'react'
import { Scale, Send, Bot, AlertCircle, Paperclip, X, FileText, Square, RefreshCw } from 'lucide-react'
import { cn } from '@/src/lib/utils'
import { api } from '@/src/lib/api'
import { MarkdownMessage } from '@/src/components/channels/MarkdownMessage'

interface HistoryItem {
  role: 'user' | 'assistant'
  content: string
  id: string
  fileName?: string
}

function NeuroLawyerHeader({ ru }: { ru: boolean }) {
  return (
    <div className="h-14 flex items-center gap-3 px-4 border-b shrink-0">
      <div className="size-9 rounded-full bg-violet-500/20 flex items-center justify-center shrink-0">
        <Scale className="size-5 text-violet-500" />
      </div>
      <div className="flex-1 min-w-0">
        <h3 className="font-semibold text-sm flex items-center gap-1.5">
          {ru ? 'Нейроюрист' : 'Neuro-Lawyer'}
          <span className="text-[9px] px-1.5 py-0.5 rounded-full bg-violet-500/20 text-violet-600 font-medium">AI</span>
        </h3>
        <p className="text-[11px] text-muted-foreground truncate">
          {ru ? 'Эксперт по трудовому праву РФ' : 'Russian labor law specialist'}
        </p>
      </div>
    </div>
  )
}

function FileBubble({ name }: { name: string }) {
  return (
    <div className="flex items-center gap-2 bg-white/10 rounded-xl px-3 py-2 mb-1.5 max-w-[220px]">
      <div className="size-8 rounded-lg bg-white/20 flex items-center justify-center shrink-0">
        <FileText className="size-4" />
      </div>
      <span className="text-xs font-medium truncate">{name}</span>
    </div>
  )
}

interface MessageListProps {
  messages: HistoryItem[]
  streaming: boolean
  ru: boolean
  endRef: React.RefObject<HTMLDivElement>
  onStop: () => void
  onRetry: () => void
}

function NeuroLawyerMessageList({ messages, streaming, ru, endRef, onStop, onRetry }: MessageListProps) {
  if (messages.length === 0) {
    return (
      <div className="flex-1 flex items-center justify-center p-6 text-center">
        <div>
          <Scale className="size-12 mx-auto mb-4 text-violet-400 opacity-40" />
          <p className="text-sm text-muted-foreground">
            {ru ? 'Задайте вопрос о трудовом праве РФ' : 'Ask a question about Russian labor law'}
          </p>
        </div>
      </div>
    )
  }

  const canRetry = !streaming && messages.length >= 2 && messages[messages.length - 1]?.role === 'assistant'

  return (
    <div className="flex-1 overflow-y-auto p-4 space-y-4">
      {messages.map((m, idx) => {
        const isLastAssistant = m.role === 'assistant' && idx === messages.length - 1
        const isEmpty = m.content === ''
        return (
          <div key={m.id} className={cn('flex gap-3', m.role === 'user' && 'flex-row-reverse')}>
            <div className={cn(
              'size-7 rounded-full flex items-center justify-center shrink-0 mt-0.5',
              m.role === 'user' ? 'bg-primary/20' : 'bg-violet-500/20',
            )}>
              {m.role === 'user'
                ? <span className="text-[10px] font-bold text-primary">Вы</span>
                : <Bot className="size-4 text-violet-500" />}
            </div>
            <div className="flex flex-col max-w-[75%]">
              <div className={cn(
                'rounded-2xl px-3.5 py-2.5 text-sm',
                m.role === 'user' ? 'bg-primary text-primary-foreground rounded-tr-sm' : 'bg-muted rounded-tl-sm',
              )}>
                {m.fileName && <FileBubble name={m.fileName} />}
                {m.role === 'assistant' && isEmpty && isLastAssistant && streaming
                  ? (
                    <div className="flex items-center gap-1 h-5">
                      <span className="size-2 rounded-full bg-violet-400 animate-pulse [animation-delay:0ms]" />
                      <span className="size-2 rounded-full bg-violet-400 animate-pulse [animation-delay:150ms]" />
                      <span className="size-2 rounded-full bg-violet-400 animate-pulse [animation-delay:300ms]" />
                    </div>
                  )
                  : m.role === 'assistant'
                    ? <MarkdownMessage content={m.content} />
                    : m.content
                      ? <p className="whitespace-pre-wrap break-words">{m.content}</p>
                      : null}
              </div>

              {/* Retry button — shown below last assistant bubble after streaming */}
              {isLastAssistant && canRetry && m.content && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="flex items-center gap-1.5 mt-1.5 self-start text-[11px] text-muted-foreground hover:text-foreground transition-colors px-1.5 py-1 rounded hover:bg-muted"
                >
                  <RefreshCw className="size-3" />
                  <span>{ru ? 'Попробовать ещё раз' : 'Try again'}</span>
                </button>
              )}
            </div>
          </div>
        )
      })}
      <div ref={endRef} />
    </div>
  )
}

function FilePreview({ file, onRemove }: { file: File; onRemove: () => void }) {
  return (
    <div className="flex items-center gap-2 bg-violet-500/10 rounded-lg px-3 py-1.5 text-xs text-violet-700 dark:text-violet-300 mb-2">
      <Paperclip className="size-3.5 shrink-0" />
      <span className="truncate max-w-[200px]">{file.name}</span>
      <button
        type="button"
        onClick={onRemove}
        className="ml-auto shrink-0 hover:text-red-500 transition-colors"
        aria-label="Удалить файл"
      >
        <X className="size-3.5" />
      </button>
    </div>
  )
}

interface InputAreaProps {
  text: string
  streaming: boolean
  ru: boolean
  file: File | null
  onTextChange: (v: string) => void
  onSend: () => void
  onStop: () => void
  onFileChange: (f: File | null) => void
}

const ACCEPTED_FILE_TYPES = '.pdf,.doc,.docx,.txt'

function NeuroLawyerInput({ text, streaming, ru, file, onTextChange, onSend, onStop, onFileChange }: InputAreaProps) {
  const textRef = useRef<HTMLTextAreaElement>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const handleKey = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      onSend()
    }
  }

  const autoResize = () => {
    const el = textRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 120)}px`
  }

  const handleFileInput = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0] ?? null
    onFileChange(f)
    e.target.value = ''
  }

  const canSend = (text.trim() || file) && !streaming

  return (
    <div className="border-t px-4 pt-3 pb-4 shrink-0 space-y-2">
      {file && <FilePreview file={file} onRemove={() => onFileChange(null)} />}
      <div className="flex items-center gap-2 rounded-2xl border border-border bg-background px-3 py-2.5 shadow-sm focus-within:border-violet-500/60 focus-within:ring-2 focus-within:ring-violet-500/20 transition-all">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          disabled={streaming}
          aria-label={ru ? 'Прикрепить файл' : 'Attach file'}
          className="shrink-0 text-muted-foreground hover:text-violet-500 transition-colors disabled:opacity-40"
        >
          <Paperclip className="size-4" />
        </button>
        <input aria-label="Выбор файла"
          ref={fileRef}
          type="file"
          accept={ACCEPTED_FILE_TYPES}
          className="hidden"
          onChange={handleFileInput}
        />
        <textarea aria-label="Спросите о трудовом праве..."
          ref={textRef}
          value={text}
          onChange={(e) => { onTextChange(e.target.value); autoResize() }}
          onKeyDown={handleKey}
          placeholder={ru ? 'Спросите о трудовом праве...' : 'Ask about labor law...'}
          rows={1}
          disabled={streaming}
          className="flex-1 resize-none bg-transparent text-sm focus:outline-none overflow-y-auto max-h-[120px] placeholder:text-muted-foreground/60 self-center"
          style={{ minHeight: '22px' }}
        />
        {streaming
          ? (
            <button
              type="button"
              onClick={onStop}
              aria-label={ru ? 'Остановить' : 'Stop'}
              className="shrink-0 size-7 rounded-full flex items-center justify-center bg-red-500 text-white transition-all hover:bg-red-600 active:scale-95"
            >
              <Square className="size-3 fill-current" />
            </button>
          )
          : (
            <button
              type="button"
              disabled={!canSend}
              onClick={onSend}
              aria-label={ru ? 'Отправить' : 'Send'}
              className="shrink-0 size-7 rounded-full flex items-center justify-center bg-violet-600 text-white transition-all disabled:opacity-30 disabled:cursor-not-allowed hover:bg-violet-700 active:scale-95"
            >
              <Send className="size-3.5" />
            </button>
          )}
      </div>
      <p className="text-[10px] text-muted-foreground/70 flex items-center justify-center gap-1">
        <AlertCircle className="size-3 shrink-0" />
        {ru
          ? 'Информация носит справочный характер. При серьёзных вопросах обратитесь к юристу.'
          : 'For informational purposes only. Consult a lawyer for serious matters.'}
      </p>
    </div>
  )
}

async function readStream(
  res: Response,
  assistantId: string,
  setMessages: React.Dispatch<React.SetStateAction<HistoryItem[]>>,
  signal: AbortSignal,
) {
  const reader = res.body?.getReader()
  const decoder = new TextDecoder()
  if (!reader) throw new Error('No body')

  signal.addEventListener('abort', () => reader.cancel())

  // Recursive pump instead of a while-loop: stream reads are inherently
  // sequential (each read depends on the previous), so they can't be
  // parallelised — recursion keeps that ordering without an await-in-loop.
  const pump = async (): Promise<void> => {
    const { value, done } = await reader.read()
    if (done || signal.aborted) return
    if (value) {
      const chunk = decoder.decode(value, { stream: true })
      for (const line of chunk.split('\n')) {
        if (!line.startsWith('data: ')) continue
        const payload = line.slice(6)
        if (payload === '[DONE]') return
        try {
          const { text: t } = JSON.parse(payload)
          if (t) {
            setMessages(prev => prev.map(m =>
              m.id === assistantId ? { ...m, content: m.content + t } : m,
            ))
          }
        } catch { /* skip bad JSON */ }
      }
    }
    return pump()
  }
  await pump()
}

export function NeuroLawyerChat({ language }: { language: string }) {
  const ru = language === 'ru'
  const [messages, setMessages] = useState<HistoryItem[]>([])
  const [text, setText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [streaming, setStreaming] = useState(false)
  const endRef = useRef<HTMLDivElement>(null)
  const msgIdRef = useRef(0)
  const abortRef = useRef<AbortController | null>(null)

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages, streaming])

  const doStream = useCallback(async (
    userMsg: HistoryItem,
    assistantId: string,
    history: { role: string; content: string }[],
    sentFile: File | null,
  ) => {
    const controller = new AbortController()
    abortRef.current = controller
    setStreaming(true)

    try {
      const res = sentFile
        ? await api.neuroLawyerChatWithFile(userMsg.content, history, sentFile)
        : await api.neuroLawyerChat(userMsg.content, history)
      await readStream(res, assistantId, setMessages, controller.signal)
    } catch {
      if (!controller.signal.aborted) {
        setMessages(prev => prev.map(m =>
          m.id === assistantId ? { ...m, content: ru ? '[Ошибка получения ответа]' : '[Error getting response]' } : m,
        ))
      }
    } finally {
      abortRef.current = null
      setStreaming(false)
    }
  }, [ru])

  const handleSend = useCallback(async () => {
    const trimmed = text.trim()
    if ((!trimmed && !file) || streaming) return
    setText('')
    const sentFile = file
    setFile(null)

    const userMsg: HistoryItem = {
      role: 'user',
      content: trimmed,
      id: String(msgIdRef.current++),
      fileName: sentFile?.name,
    }
    const assistantId = String(msgIdRef.current++)
    const history = messages.map(m => ({ role: m.role, content: m.content }))

    setMessages(prev => [...prev, userMsg, { role: 'assistant', content: '', id: assistantId }])
    await doStream(userMsg, assistantId, history, sentFile)
  }, [text, file, streaming, messages, doStream])

  const handleStop = useCallback(() => {
    abortRef.current?.abort()
    abortRef.current = null
    setStreaming(false)
  }, [])

  const handleRetry = useCallback(async () => {
    const lastUserIdx = messages.findLastIndex(m => m.role === 'user')
    if (lastUserIdx === -1) return
    const lastUserMsg = messages[lastUserIdx]
    const assistantId = String(msgIdRef.current++)
    const history = messages.slice(0, lastUserIdx).map(m => ({ role: m.role, content: m.content }))

    setMessages(prev => [
      ...prev.slice(0, -1),
      { role: 'assistant', content: '', id: assistantId },
    ])
    await doStream(lastUserMsg, assistantId, history, null)
  }, [messages, doStream])

  return (
    <div className="flex flex-col h-full">
      <NeuroLawyerHeader ru={ru} />
      <NeuroLawyerMessageList
        messages={messages}
        streaming={streaming}
        ru={ru}
        endRef={endRef}
        onStop={handleStop}
        onRetry={handleRetry}
      />
      <NeuroLawyerInput
        text={text}
        streaming={streaming}
        ru={ru}
        file={file}
        onTextChange={setText}
        onSend={handleSend}
        onStop={handleStop}
        onFileChange={setFile}
      />
    </div>
  )
}
