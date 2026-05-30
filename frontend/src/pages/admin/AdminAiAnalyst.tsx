import { useState, useRef, useEffect } from 'react'
import ReactMarkdown from 'react-markdown'
import { Send, Bot, Loader2 } from 'lucide-react'
import { getAdminAuthHeaders, type AiChatMessage } from '@/src/lib/adminApi'

const PERIOD_OPTIONS = [7, 30, 90] as const

const QUICK_QUESTIONS = [
  'Какая когорта пользователей наиболее ценная?',
  'Как снизить churn rate?',
  'Какие функции улучшают retention?',
  'Как вырастить MRR на 20%?',
  'Какие UTM-кампании наиболее эффективны?',
  'Проанализируй RFM-сегменты и дай рекомендации',
  'Как оптимизировать CAC?',
  'Какие метрики говорят о проблемах с продуктом?',
]

interface Message { id: number; role: 'user' | 'assistant'; content: string }

async function streamChat(
  message: string,
  history: AiChatMessage[],
  contextPeriod: number,
  onChunk: (chunk: string) => void,
): Promise<void> {
  const resp = await fetch('/api/admin/ai-analyst/chat', {
    method: 'POST',
    headers: { ...getAdminAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ message, history, context_period: contextPeriod }),
  })
  if (!resp.ok || !resp.body) throw new Error(`Error ${resp.status}`)

  const reader = resp.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''

  // Recursive pump instead of a while-loop: SSE stream reads are inherently
  // sequential and can't be parallelised, so recursion preserves the ordering
  // (and the running `buffer`) without an await-in-loop.
  const pump = async (): Promise<void> => {
    const { done, value } = await reader.read()
    if (done) return
    buffer += decoder.decode(value, { stream: true })
    const lines = buffer.split('\n')
    buffer = lines.pop() ?? ''
    for (const line of lines) {
      if (!line.startsWith('data: ')) continue
      const raw = line.slice(6)
      if (raw === '[DONE]') return
      try {
        const parsed = JSON.parse(raw) as { text?: string }
        if (parsed.text) onChunk(parsed.text)
      } catch {
        // ignore malformed chunks
      }
    }
    return pump()
  }
  await pump()
}

export default function AdminAiAnalyst() {
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState('')
  const [loading, setLoading] = useState(false)
  const [contextPeriod, setContextPeriod] = useState(30)
  const bottomRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' })
  }, [messages])

  async function sendMessage(text: string) {
    if (!text.trim() || loading) return
    const nextId = Date.now()
    const userMsg: Message = { id: nextId, role: 'user', content: text.trim() }
    setMessages((prev) => [...prev, userMsg])
    setInput('')
    setLoading(true)

    const history: AiChatMessage[] = messages.map((m) => ({ role: m.role, content: m.content }))
    const assistantMsg: Message = { id: nextId + 1, role: 'assistant', content: '' }
    setMessages((prev) => [...prev, assistantMsg])

    try {
      await streamChat(
        userMsg.content,
        history,
        contextPeriod,
        (chunk) => {
          setMessages((prev) => {
            const updated = [...prev]
            const last = updated[updated.length - 1]
            if (last?.role === 'assistant') {
              updated[updated.length - 1] = { ...last, content: last.content + chunk }
            }
            return updated
          })
        },
      )
    } catch {
      setMessages((prev) => {
        const updated = [...prev]
        const last = updated[updated.length - 1]
        if (last?.role === 'assistant') {
          updated[updated.length - 1] = { ...last, content: '[Ошибка получения ответа]' }
        }
        return updated
      })
    } finally {
      setLoading(false)
    }
  }

  function handleKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      sendMessage(input)
    }
  }

  return (
    <div className="flex flex-col h-[calc(100vh-4rem)]">
      <div className="flex items-center justify-between px-6 py-4 border-b">
        <div className="flex items-center gap-2">
          <Bot className="size-5 text-primary" />
          <div>
            <h1 className="text-lg font-bold leading-none">AI-аналитик</h1>
            <p className="text-xs text-muted-foreground mt-0.5">На базе DeepSeek Reasoner</p>
          </div>
        </div>
        <div className="flex gap-1 rounded-lg border p-1">
          {PERIOD_OPTIONS.map((p) => (
            <button type="button"
              key={p}
              onClick={() => setContextPeriod(p)}
              className={`text-xs px-2.5 py-1.5 rounded-md transition-colors ${contextPeriod === p ? 'bg-primary text-primary-foreground' : 'text-muted-foreground hover:bg-muted'}`}
            >
              {p}д
            </button>
          ))}
        </div>
      </div>

      <div className="flex-1 overflow-y-auto p-4 space-y-4">
        {messages.length === 0 && (
          <div className="space-y-4">
            <div className="text-center py-8">
              <Bot className="size-10 text-muted-foreground mx-auto mb-2" />
              <p className="text-sm text-muted-foreground">Задайте вопрос об аналитике продукта</p>
            </div>
            <div className="grid sm:grid-cols-2 gap-2">
              {QUICK_QUESTIONS.map((q) => (
                <button type="button"
                  key={q}
                  onClick={() => sendMessage(q)}
                  className="text-left text-xs p-3 rounded-lg border border-border/60 bg-muted/30 hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
                >
                  {q}
                </button>
              ))}
            </div>
          </div>
        )}

        {messages.map((msg) => (
          <div key={msg.id} className={`flex ${msg.role === 'user' ? 'justify-end' : 'justify-start'}`}>
            <div className={`max-w-[85%] rounded-xl px-4 py-3 text-sm ${msg.role === 'user' ? 'bg-primary text-primary-foreground' : 'bg-muted border border-border/40'}`}>
              {msg.role === 'assistant' ? (
                <div className="prose prose-sm dark:prose-invert max-w-none">
                  <ReactMarkdown>{msg.content || (loading && msg.id === messages[messages.length - 1]?.id ? '▋' : '')}</ReactMarkdown>
                </div>
              ) : (
                <span className="whitespace-pre-wrap">{msg.content}</span>
              )}
            </div>
          </div>
        ))}
        <div ref={bottomRef} />
      </div>

      <div className="border-t px-4 py-3">
        <div className="flex gap-2 items-end">
          <textarea aria-label="Задайте вопрос об аналитике... (Enter для отправки)"
            ref={textareaRef}
            value={input}
            onChange={(e) => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Задайте вопрос об аналитике... (Enter для отправки)"
            rows={2}
            className="flex-1 resize-none text-sm rounded-lg border border-border bg-background px-3 py-2 focus:outline-none focus:ring-2 focus:ring-primary/40 placeholder:text-muted-foreground"
            disabled={loading}
          />
          <button type="button"
            onClick={() => sendMessage(input)}
            disabled={loading || !input.trim()}
            className="p-2.5 rounded-lg bg-primary text-primary-foreground disabled:opacity-50 hover:bg-primary/90 transition-colors shrink-0"
          >
            {loading ? <Loader2 className="size-4 animate-spin" /> : <Send className="size-4" />}
          </button>
        </div>
        <p className="text-[10px] text-muted-foreground mt-1.5">
          Shift+Enter: новая строка. Контекст метрик: последние {contextPeriod} дней.
        </p>
      </div>
    </div>
  )
}
