import { useState, useRef, useEffect, useCallback } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { employerApi, EmployerCandidate } from '@/src/lib/employerApi'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { Textarea } from '@/src/components/ui/textarea'
import { ScrollArea } from '@/src/components/ui/scroll-area'
import { Avatar, AvatarFallback } from '@/src/components/ui/avatar'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog'
import {
  Send, Bot, UserSearch, FileText, Users, X, MapPin, Search,
  Briefcase, ClipboardList, MessageSquarePlus, Target, Square, RefreshCw,
} from 'lucide-react'
import { useAppStore } from '@/src/lib/store'
import { cn } from '@/src/lib/utils'

interface Message {
  role: 'user' | 'assistant'
  content: string
  attachedCandidate?: EmployerCandidate
}

/* ── Candidate Picker Dialog ──────────────────────────── */

function CandidatePickerDialog({ open, onClose, onSelect, language }: {
  open: boolean
  onClose: () => void
  onSelect: (c: EmployerCandidate) => void
  language: 'ru' | 'en'
}) {
  const tp = {
    ru: {
      title: 'Прикрепить кандидата',
      searchPlaceholder: 'Поиск по имени, навыкам...',
      loading: 'Загрузка...',
      notFound: 'Кандидаты не найдены',
      resume: 'Резюме',
    },
    en: {
      title: 'Attach candidate',
      searchPlaceholder: 'Search by name, skills...',
      loading: 'Loading...',
      notFound: 'No candidates found',
      resume: 'Resume',
    },
  }[language]

  const expMap: Record<string, string> = language === 'ru'
    ? {
        noExperience: 'Без опыта',
        between1And3: '1–3 года',
        between3And6: '3–6 лет',
        moreThan6: '6+ лет',
        junior: 'Junior',
        middle: 'Middle',
        senior: 'Senior',
        lead: 'Lead',
      }
    : {
        noExperience: 'No experience',
        between1And3: '1–3 years',
        between3And6: '3–6 years',
        moreThan6: '6+ years',
        junior: 'Junior',
        middle: 'Middle',
        senior: 'Senior',
        lead: 'Lead',
      }

  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const LIMIT = 20

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300)
    return () => clearTimeout(t)
  }, [search])

  const { data, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ['candidate-picker', debouncedSearch],
    queryFn: ({ pageParam = 1 }) =>
      employerApi.getCandidates({ search: debouncedSearch, limit: LIMIT, page: pageParam }),
    getNextPageParam: (lastPage, allPages) => {
      const loaded = allPages.length * LIMIT
      return loaded < (lastPage as EmployerCandidate[]).length ? allPages.length + 1 : undefined
    },
    initialPageParam: 1,
    enabled: open,
    staleTime: 2 * 60 * 1000,
  })

  const allCandidates: EmployerCandidate[] = data?.pages.flat() ?? []

  const handleScroll = useCallback(() => {
    const el = listRef.current
    if (!el || !hasNextPage || isFetchingNextPage) return
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 100) fetchNextPage()
  }, [hasNextPage, isFetchingNextPage, fetchNextPage])

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg max-h-[70vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>{tp.title}</DialogTitle>
        </DialogHeader>
        <div className="relative">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder={tp.searchPlaceholder}
            className="pl-9"
            value={search}
            onChange={e => setSearch(e.target.value)}
            ref={el => { el?.focus() }}
          />
        </div>
        <div ref={listRef} onScroll={handleScroll} className="flex-1 overflow-y-auto space-y-1 min-h-0">
          {isLoading && <p className="text-sm text-muted-foreground p-3">{tp.loading}</p>}
          {allCandidates.map(c => (
            <button
              key={c.id}
              onClick={() => { onSelect(c); onClose() }}
              className="w-full text-left p-3 rounded-lg border hover:bg-accent transition-colors"
            >
              <p className="font-medium text-sm">{c.name}</p>
              <div className="flex items-center gap-3 text-xs text-muted-foreground mt-1 flex-wrap">
                {c.job_title && (
                  <span className="flex items-center gap-1">
                    <Briefcase className="w-3 h-3" />
                    {c.job_title}
                  </span>
                )}
                {c.location && (
                  <span className="flex items-center gap-1">
                    <MapPin className="w-3 h-3" />
                    {c.location}
                  </span>
                )}
                {c.experience_level && (
                  <span>{expMap[c.experience_level] || c.experience_level}</span>
                )}
                {c.has_resume && (
                  <span className="text-green-600 dark:text-green-400 flex items-center gap-1">
                    <FileText className="w-3 h-3" />
                    {tp.resume}
                  </span>
                )}
              </div>
              {c.skills.length > 0 && (
                <div className="flex flex-wrap gap-1 mt-1.5">
                  {c.skills.slice(0, 5).map(s => (
                    <span key={s} className="px-1.5 py-0.5 bg-muted rounded text-[10px]">{s}</span>
                  ))}
                  {c.skills.length > 5 && (
                    <span className="text-[10px] text-muted-foreground">+{c.skills.length - 5}</span>
                  )}
                </div>
              )}
            </button>
          ))}
          {isFetchingNextPage && (
            <p className="text-sm text-muted-foreground p-3 text-center">{tp.loading}</p>
          )}
          {!isLoading && allCandidates.length === 0 && (
            <p className="text-sm text-muted-foreground p-3 text-center">{tp.notFound}</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

/* ── Attached Candidate Badge ─────────────────────────── */

function AttachedCandidateBadge({ candidate, onRemove, expMap }: {
  candidate: EmployerCandidate
  onRemove?: () => void
  expMap: Record<string, string>
}) {
  return (
    <div className="flex items-start gap-2 p-2.5 rounded-lg border bg-muted/40 text-sm">
      <Users className="w-4 h-4 text-primary mt-0.5 shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="font-medium truncate">{candidate.name}</p>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          {candidate.job_title && <span>{candidate.job_title}</span>}
          {candidate.location && <span>{candidate.location}</span>}
          {candidate.experience_level && (
            <span>{expMap[candidate.experience_level] || candidate.experience_level}</span>
          )}
        </div>
      </div>
      {onRemove && (
        <button onClick={onRemove} className="text-muted-foreground hover:text-destructive shrink-0">
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  )
}

/* ── Main Component ───────────────────────────────────── */

export default function EmployerAIChat() {
  const { user, theme, language } = useAppStore()

  const t = {
    ru: {
      heading: 'AI-помощник рекрутера',
      subheading: 'Помогу найти кандидатов, проанализировать резюме, составить описание вакансии или подготовить вопросы для интервью.',
      suggestions: [
        { icon: UserSearch, text: 'Как найти сильного BIM-координатора на рынке?' },
        { icon: ClipboardList, text: 'Составь описание вакансии стажёра-проектировщика' },
        { icon: Target, text: 'Какие вопросы задать на собеседовании инженера ПТО?' },
        { icon: MessageSquarePlus, text: 'Напиши приглашение кандидату на собеседование' },
      ],
      placeholderDefault: 'Поиск кандидатов, анализ резюме, вопросы для интервью...',
      placeholderCandidate: 'Задайте вопрос об этом кандидате...',
      attachCandidate: 'Прикрепить кандидата',
      stopGeneration: 'Остановить генерацию',
      regenerate: 'Перегенерировать',
      tryAgain: 'Попробовать ещё раз',
      errorMessage: 'Произошла ошибка. Попробуйте снова.',
      expMap: {
        noExperience: 'Без опыта',
        between1And3: '1–3 года',
        between3And6: '3–6 лет',
        moreThan6: '6+ лет',
        junior: 'Junior',
        middle: 'Middle',
        senior: 'Senior',
        lead: 'Lead',
      },
    },
    en: {
      heading: 'AI Recruiter Assistant',
      subheading: 'I can help you find candidates, analyse resumes, write vacancy descriptions, or prepare interview questions.',
      suggestions: [
        { icon: UserSearch, text: 'How to find a strong BIM coordinator on the market?' },
        { icon: ClipboardList, text: 'Write a job description for a designer intern' },
        { icon: Target, text: 'What questions to ask at a PTO engineer interview?' },
        { icon: MessageSquarePlus, text: 'Write a candidate interview invitation' },
      ],
      placeholderDefault: 'Search candidates, analyse resumes, interview questions...',
      placeholderCandidate: 'Ask a question about this candidate...',
      attachCandidate: 'Attach candidate',
      stopGeneration: 'Stop generation',
      regenerate: 'Regenerate',
      tryAgain: 'Try again',
      errorMessage: 'An error occurred. Please try again.',
      expMap: {
        noExperience: 'No experience',
        between1And3: '1–3 years',
        between3And6: '3–6 years',
        moreThan6: '6+ years',
        junior: 'Junior',
        middle: 'Middle',
        senior: 'Senior',
        lead: 'Lead',
      },
    },
  }[language]

  const [st, setSt] = useState({ messages: [] as Message[], input: '', attachedCandidate: null as EmployerCandidate | null, pickerOpen: false, isStreaming: false })
  const messages = st.messages
  const setMessages = (v: Message[] | ((p: Message[]) => Message[])) => setSt(s => ({ ...s, messages: typeof v === 'function' ? v(s.messages) : v }))
  const input = st.input
  const setInput = (v: string) => setSt(s => ({ ...s, input: v }))
  const attachedCandidate = st.attachedCandidate
  const setAttachedCandidate = (v: EmployerCandidate | null) => setSt(s => ({ ...s, attachedCandidate: v }))
  const pickerOpen = st.pickerOpen
  const setPickerOpen = (v: boolean) => setSt(s => ({ ...s, pickerOpen: v }))
  const isStreaming = st.isStreaming
  const setIsStreaming = (v: boolean) => setSt(s => ({ ...s, isStreaming: v }))
  const abortRef = useRef<AbortController | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const scrollToBottom = useCallback(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight
  }, [])

  useEffect(() => { scrollToBottom() }, [messages, scrollToBottom])

  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`
  }, [input])

  const buildFullMessage = (text: string, candidate: EmployerCandidate | null): string => {
    if (!candidate) return text
    const expMap = t.expMap
    const skills = candidate.skills.length > 0 ? candidate.skills.join(', ') : 'не указаны'
    return `[Прикреплённый кандидат]
Имя: ${candidate.name}
Должность: ${candidate.job_title || 'Не указана'}
Город: ${candidate.location || 'Не указан'}
Уровень: ${candidate.experience_level ? (expMap[candidate.experience_level] || candidate.experience_level) : 'Не указан'}
Направление: ${candidate.desired_direction || 'Не указано'}
Зарплатные ожидания: ${candidate.salary_expectation || 'Не указаны'}
Навыки: ${skills}
Резюме: ${candidate.has_resume ? 'Есть' : 'Нет'}

${text}`
  }

  const sendMessage = async (text: string) => {
    if (!text.trim() || isStreaming) return

    const userMsg: Message = {
      role: 'user',
      content: text,
      attachedCandidate: attachedCandidate || undefined,
    }
    const currentCandidate = attachedCandidate
    const history = messages.map(m => ({ role: m.role, content: m.content }))
    const fullMessage = buildFullMessage(text, currentCandidate)

    setMessages(prev => [...prev, userMsg])
    setInput('')
    setAttachedCandidate(null)
    setIsStreaming(true)
    setMessages(prev => [...prev, { role: 'assistant', content: '' }])

    const controller = new AbortController()
    abortRef.current = controller

    try {
      await employerApi.sendChatStream(
        fullMessage,
        history,
        (token) => {
          setMessages(prev => {
            const updated = [...prev]
            const last = updated[updated.length - 1]
            if (last.role === 'assistant') {
              updated[updated.length - 1] = { ...last, content: last.content + token }
            }
            return updated
          })
          scrollToBottom()
        },
        currentCandidate?.id,
        controller.signal,
      )
    } catch (err: any) {
      if (err?.name === 'AbortError') return
      setMessages(prev => {
        const updated = [...prev]
        const last = updated[updated.length - 1]
        if (last.role === 'assistant' && last.content === '') {
          updated[updated.length - 1] = { ...last, content: t.errorMessage }
        }
        return updated
      })
    } finally {
      setIsStreaming(false)
      abortRef.current = null
    }
  }

  const handleStop = () => {
    abortRef.current?.abort()
    abortRef.current = null
    setIsStreaming(false)
  }

  const handleRegenerate = () => {
    const lastUserIdx = messages.findLastIndex(m => m.role === 'user')
    if (lastUserIdx === -1) return
    const lastUserMsg = messages[lastUserIdx]
    setMessages(prev => prev.slice(0, -1))
    const history = messages.slice(0, lastUserIdx).map(m => ({ role: m.role, content: m.content }))
    const fullMessage = buildFullMessage(lastUserMsg.content, lastUserMsg.attachedCandidate || null)

    setIsStreaming(true)
    setMessages(prev => [...prev, { role: 'assistant', content: '' }])

    const controller = new AbortController()
    abortRef.current = controller

    employerApi.sendChatStream(
      fullMessage,
      history,
      (token) => {
        setMessages(prev => {
          const updated = [...prev]
          const last = updated[updated.length - 1]
          if (last.role === 'assistant') {
            updated[updated.length - 1] = { ...last, content: last.content + token }
          }
          return updated
        })
        scrollToBottom()
      },
      lastUserMsg.attachedCandidate?.id,
      controller.signal,
    ).catch((err: any) => {
      if (err?.name === 'AbortError') return
      setMessages(prev => {
        const updated = [...prev]
        const last = updated[updated.length - 1]
        if (last.role === 'assistant' && last.content === '') {
          updated[updated.length - 1] = { ...last, content: t.errorMessage }
        }
        return updated
      })
    }).finally(() => {
      setIsStreaming(false)
      abortRef.current = null
    })
  }

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault()
    sendMessage(input)
  }

  const canRegenerate = !isStreaming && messages.length >= 2 && messages[messages.length - 1]?.role === 'assistant'

  const initials = user?.name
    ? user.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
    : '??'

  return (
    <div className="h-[calc(100vh-4rem)] flex flex-col -m-4 -mb-20 md:-m-6 md:-mb-20 lg:-mb-4 pb-14 lg:pb-0">
      <div className="flex-1 flex flex-col overflow-hidden min-h-0">
        <ScrollArea className="flex-1 p-4 md:p-6" ref={scrollRef}>
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center space-y-6 py-12">
              <div className="p-4 bg-primary/10 rounded-full">
                <Bot className="w-12 h-12 text-primary" />
              </div>
              <div className="text-center space-y-2">
                <h2 className="text-xl font-semibold">
                  {t.heading}
                </h2>
                <p className="text-muted-foreground max-w-md">
                  {t.subheading}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-lg">
                {t.suggestions.map((s) => (
                  <button
                    key={s.text}
                    onClick={() => sendMessage(s.text)}
                    className={cn(
                      "flex items-center gap-3 p-3 rounded-lg border text-left text-sm transition-colors",
                      "hover:bg-accent hover:border-primary/30"
                    )}
                  >
                    <s.icon className="w-4 h-4 text-primary shrink-0" />
                    <span>{s.text}</span>
                  </button>
                ))}
              </div>
            </div>
          ) : (
            <div className="space-y-6 max-w-4xl mx-auto">
              {messages.map((msg, mi) => (
                <div key={msg.id ?? `${msg.role}-${mi}`} className={cn("flex gap-3", msg.role === 'user' && "flex-row-reverse")}>
                  <Avatar className="w-8 h-8 shrink-0 mt-1">
                    <AvatarFallback className={cn(
                      msg.role === 'assistant' ? "bg-primary/10 text-primary" : "bg-muted"
                    )}>
                      {msg.role === 'assistant' ? <Bot className="w-4 h-4" /> : initials}
                    </AvatarFallback>
                  </Avatar>
                  <div className={cn("flex flex-col min-w-0 flex-1", msg.role === 'user' && "items-end")}>
                    <div className={cn(
                      "rounded-2xl px-5 py-4",
                      msg.role === 'user'
                        ? "max-w-[75%] bg-primary text-primary-foreground text-sm"
                        : cn("max-w-[85%]", theme === 'dark' ? "bg-slate-800 text-slate-200" : "bg-white border border-slate-200 text-slate-800")
                    )}>
                      {msg.role === 'user' && msg.attachedCandidate && (
                        <div className="mb-2 p-2 rounded bg-primary-foreground/10 text-primary-foreground">
                          <div className="flex items-center gap-1.5 text-xs font-medium">
                            <Users className="w-3 h-3" />
                            {msg.attachedCandidate.name}
                          </div>
                          <div className="text-xs opacity-80 mt-0.5">
                            {msg.attachedCandidate.job_title}
                            {msg.attachedCandidate.location && ` · ${msg.attachedCandidate.location}`}
                          </div>
                        </div>
                      )}
                      {msg.role === 'assistant' ? (
                        <div className="chat-markdown">
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>
                            {msg.content}
                          </ReactMarkdown>
                          {isStreaming && mi === messages.length - 1 && (
                            <span className="inline-block w-2 h-5 bg-primary/60 animate-pulse ml-0.5 -mb-1 rounded-sm" />
                          )}
                        </div>
                      ) : (
                        <div className="whitespace-pre-wrap break-words">{msg.content}</div>
                      )}
                    </div>
                    {msg.role === 'assistant' && mi === messages.length - 1 && !isStreaming && msg.content && canRegenerate && (
                      <button
                        onClick={handleRegenerate}
                        className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground transition-colors px-1.5 py-1 rounded hover:bg-muted mt-1 self-start"
                        title={t.regenerate}
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>{t.tryAgain}</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          )}
        </ScrollArea>

        <div className="border-t p-4">
          <div className="max-w-4xl mx-auto space-y-2">
            {attachedCandidate && (
              <AttachedCandidateBadge candidate={attachedCandidate} onRemove={() => setAttachedCandidate(null)} expMap={t.expMap} />
            )}
            <form onSubmit={handleSubmit} className="flex gap-2">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setPickerOpen(true)}
                disabled={isStreaming}
                title={t.attachCandidate}
              >
                <Users className="w-4 h-4" />
              </Button>
              <Textarea
                ref={inputRef}
                value={input}
                onChange={e => setInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    if (input.trim() && !isStreaming) handleSubmit(e)
                  }
                }}
                placeholder={attachedCandidate ? t.placeholderCandidate : t.placeholderDefault}
                disabled={isStreaming}
                rows={1}
                className="flex-1 resize-none min-h-0 max-h-[160px] self-end"
              />
              {isStreaming ? (
                <Button type="button" size="icon" variant="outline" onClick={handleStop} title={t.stopGeneration}>
                  <Square className="w-3.5 h-3.5 fill-current" />
                </Button>
              ) : (
                <Button type="submit" size="icon" disabled={!input.trim()}>
                  <Send className="w-4 h-4" />
                </Button>
              )}
            </form>
          </div>
        </div>
      </div>

      <CandidatePickerDialog
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={setAttachedCandidate}
        language={language}
      />
    </div>
  )
}
