import React, { useState, useRef, useEffect, useCallback } from 'react'
import { useInfiniteQuery } from '@tanstack/react-query'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { api, Vacancy } from '@/src/lib/api'
import { Card } from '@/src/components/ui/card'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { Textarea } from '@/src/components/ui/textarea'
import { ScrollArea } from '@/src/components/ui/scroll-area'
import { Avatar, AvatarFallback, AvatarImage } from '@/src/components/ui/avatar'
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/src/components/ui/dialog'
import { Send, Bot, Sparkles, FileText, Briefcase, PenTool, X, Building2, MapPin, Search, Square, RefreshCw } from 'lucide-react'
import { useAppStore } from '@/src/lib/store'
import { useSeoMeta } from '@/src/hooks/useSeoMeta'
import { cn } from '@/src/lib/utils'

interface Message {
  role: 'user' | 'assistant'
  content: string
  attachedVacancy?: Vacancy
}

const EXP_MAP: Record<string, string> = {
  noExperience: 'Без опыта',
  between1And3: '1–3 года',
  between3And6: '3–6 лет',
  moreThan6: '6+ лет',
}

function VacancyPickerDialog({ open, onClose, onSelect, ru }: {
  open: boolean
  onClose: () => void
  onSelect: (v: Vacancy) => void
  ru: boolean
}) {
  const [search, setSearch] = useState('')
  const [debouncedSearch, setDebouncedSearch] = useState('')
  const listRef = useRef<HTMLDivElement>(null)
  const LIMIT = 20

  useEffect(() => {
    const t = setTimeout(() => setDebouncedSearch(search), 300)
    return () => clearTimeout(t)
  }, [search])

  const { data, isLoading, fetchNextPage, hasNextPage, isFetchingNextPage } = useInfiniteQuery({
    queryKey: ['vacancy-picker', debouncedSearch],
    queryFn: ({ pageParam = 1 }) => api.getVacancies({ search: debouncedSearch, limit: LIMIT, page: pageParam }),
    getNextPageParam: (lastPage, allPages) => {
      const loaded = allPages.length * LIMIT
      return loaded < lastPage.total ? allPages.length + 1 : undefined
    },
    initialPageParam: 1,
    enabled: open,
    staleTime: 2 * 60 * 1000,
  })

  const allVacancies = data?.pages.flatMap(p => p.data) ?? []
  const total = data?.pages[0]?.total ?? 0

  const handleScroll = useCallback(() => {
    const el = listRef.current
    if (!el || !hasNextPage || isFetchingNextPage) return
    if (el.scrollTop + el.clientHeight >= el.scrollHeight - 100) {
      fetchNextPage()
    }
  }, [hasNextPage, isFetchingNextPage, fetchNextPage])

  return (
    <Dialog open={open} onOpenChange={onClose}>
      <DialogContent className="max-w-lg max-h-[70vh] flex flex-col">
        <DialogHeader>
          <DialogTitle>{ru ? 'Прикрепить вакансию' : 'Attach vacancy'}</DialogTitle>
        </DialogHeader>
        <div className="relative">
          <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder={ru ? 'Поиск по названию, компании...' : 'Search by title, company...'}
            className="pl-9"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            ref={(el) => { el?.focus() }}
          />
        </div>
        {total > 0 && (
          <p className="text-xs text-muted-foreground px-1">
            {ru ? `Найдено: ${total} вакансий` : `Found: ${total} vacancies`}
          </p>
        )}
        <div ref={listRef} onScroll={handleScroll} className="flex-1 overflow-y-auto space-y-1 min-h-0">
          {isLoading && (
            <p className="text-sm text-muted-foreground p-3">{ru ? 'Загрузка...' : 'Loading...'}</p>
          )}
          {allVacancies.map((v) => (
            <button
              key={v.id}
              onClick={() => { onSelect(v); onClose() }}
              className="w-full text-left p-3 rounded-lg border hover:bg-accent transition-colors"
            >
              <p className="font-medium text-sm">{v.title}</p>
              <div className="flex items-center gap-3 text-xs text-muted-foreground mt-1">
                <span className="flex items-center gap-1">
                  <Building2 className="w-3 h-3" />
                  {v.company}
                </span>
                <span className="flex items-center gap-1">
                  <MapPin className="w-3 h-3" />
                  {v.area}
                </span>
                {(v.salary_from || v.salary_to) && (
                  <span>
                    {[
                      v.salary_from && (ru ? `от ${v.salary_from.toLocaleString()}` : `from ${v.salary_from.toLocaleString()}`),
                      v.salary_to && (ru ? `до ${v.salary_to.toLocaleString()}` : `to ${v.salary_to.toLocaleString()}`),
                    ].filter(Boolean).join(' ')} ₽
                  </span>
                )}
              </div>
            </button>
          ))}
          {isFetchingNextPage && (
            <p className="text-sm text-muted-foreground p-3 text-center">{ru ? 'Загрузка...' : 'Loading...'}</p>
          )}
          {!isLoading && allVacancies.length === 0 && (
            <p className="text-sm text-muted-foreground p-3 text-center">{ru ? 'Ничего не найдено' : 'Nothing found'}</p>
          )}
        </div>
      </DialogContent>
    </Dialog>
  )
}

function AttachedVacancyBadge({ vacancy, onRemove, ru }: { vacancy: Vacancy; onRemove?: () => void; ru: boolean }) {
  const salary = (vacancy.salary_from || vacancy.salary_to)
    ? [
        vacancy.salary_from && (ru ? `от ${vacancy.salary_from.toLocaleString()}` : `from ${vacancy.salary_from.toLocaleString()}`),
        vacancy.salary_to && (ru ? `до ${vacancy.salary_to.toLocaleString()}` : `to ${vacancy.salary_to.toLocaleString()}`),
      ].filter(Boolean).join(' ') + ' ₽'
    : null

  return (
    <div className="flex items-start gap-2 p-2.5 rounded-lg border bg-muted/40 text-sm">
      <Briefcase className="w-4 h-4 text-primary mt-0.5 shrink-0" />
      <div className="flex-1 min-w-0">
        <p className="font-medium truncate">{vacancy.title}</p>
        <div className="flex items-center gap-2 text-xs text-muted-foreground">
          <span>{vacancy.company}</span>
          <span>{vacancy.area}</span>
          {salary && <span>{salary}</span>}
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


export default function Chat() {
  const { user, theme, language } = useAppStore()
  useSeoMeta({
    title: language === 'ru' ? 'AI-Ассистент карьеры в строительной отрасли | Траектория' : 'AI Career Assistant for the Construction Industry | Trajectory',
    description: language === 'ru'
      ? 'Спросите AI-ассистента о ролях, навыках, стажировках и работодателях строительной отрасли — ответы на основе реальных данных вакансий по всей России.'
      : 'Ask the AI assistant about construction-industry roles, skills, internships and employers — answers grounded in real vacancy data across Russia.',
  })
  const ru = language === 'ru'

  const suggestions = [
    { icon: Briefcase, text: ru ? 'Какие навыки самые востребованные у BIM-моделлера?' : 'What skills are most in demand for a BIM modeller?' },
    { icon: PenTool, text: ru ? 'Напиши сопроводительное письмо на стажировку проектировщика' : 'Write a cover letter for a designer internship' },
    { icon: FileText, text: ru ? 'Проанализируй мое резюме и дай советы' : 'Analyze my resume and give advice' },
    { icon: Sparkles, text: ru ? 'Какая средняя зарплата инженера-проектировщика?' : 'What is the average design engineer salary?' },
  ]

  const [st, setSt] = useState({ messages: [] as Message[], input: '', attachedVacancy: null as Vacancy | null, pickerOpen: false, isStreaming: false })
  const messages = st.messages
  const setMessages = (v: Message[] | ((p: Message[]) => Message[])) => setSt(s => ({ ...s, messages: typeof v === 'function' ? v(s.messages) : v }))
  const input = st.input
  const setInput = (v: string) => setSt(s => ({ ...s, input: v }))
  const attachedVacancy = st.attachedVacancy
  const setAttachedVacancy = (v: Vacancy | null) => setSt(s => ({ ...s, attachedVacancy: v }))
  const pickerOpen = st.pickerOpen
  const setPickerOpen = (v: boolean) => setSt(s => ({ ...s, pickerOpen: v }))
  const isStreaming = st.isStreaming
  const setIsStreaming = (v: boolean) => setSt(s => ({ ...s, isStreaming: v }))
  const abortRef = useRef<AbortController | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)

  const scrollToBottom = useCallback(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [])

  useEffect(() => {
    scrollToBottom()
  }, [messages, scrollToBottom])

  useEffect(() => {
    const el = inputRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`
  }, [input])

  const buildFullMessage = (text: string, vacancy: Vacancy | null): string => {
    if (!vacancy) return text
    const salary = (vacancy.salary_from || vacancy.salary_to)
      ? [vacancy.salary_from && `от ${vacancy.salary_from.toLocaleString()}`, vacancy.salary_to && `до ${vacancy.salary_to.toLocaleString()}`].filter(Boolean).join(' ') + ' руб.'
      : 'не указана'
    const skills = vacancy.key_skills.length > 0 ? vacancy.key_skills.join(', ') : 'не указаны'
    return `[Прикреплённая вакансия]
Название: ${vacancy.title}
Компания: ${vacancy.company}
Город: ${vacancy.area}
Направление: ${vacancy.direction}
Опыт: ${EXP_MAP[vacancy.experience] || vacancy.experience}
Зарплата: ${salary}
Навыки: ${skills}
Ссылка: ${vacancy.url}

${text}`
  }

  const sendMessage = async (text: string) => {
    if (!text.trim() || isStreaming) return

    const userMsg: Message = { role: 'user', content: text, attachedVacancy: attachedVacancy || undefined }
    const currentVacancy = attachedVacancy
    const history = messages.map(m => ({ role: m.role, content: m.content }))
    const fullMessage = buildFullMessage(text, currentVacancy)

    setMessages(prev => [...prev, userMsg])
    setInput('')
    setAttachedVacancy(null)
    setIsStreaming(true)

    // Add empty assistant message that we'll stream into
    setMessages(prev => [...prev, { role: 'assistant', content: '' }])

    const controller = new AbortController()
    abortRef.current = controller

    try {
      await api.sendChatMessageStream(fullMessage, history, (token) => {
        setMessages(prev => {
          const updated = [...prev]
          const last = updated[updated.length - 1]
          if (last.role === 'assistant') {
            updated[updated.length - 1] = { ...last, content: last.content + token }
          }
          return updated
        })
        scrollToBottom()
      }, controller.signal)
    } catch (err: any) {
      if (err?.name === 'AbortError') return // stopped by user
      setMessages(prev => {
        const updated = [...prev]
        const last = updated[updated.length - 1]
        if (last.role === 'assistant' && last.content === '') {
          updated[updated.length - 1] = { ...last, content: ru ? 'Произошла ошибка. Попробуйте снова.' : 'An error occurred. Please try again.' }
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
    // Find the last user message and resend it
    const lastUserIdx = messages.findLastIndex(m => m.role === 'user')
    if (lastUserIdx === -1) return
    const lastUserMsg = messages[lastUserIdx]
    // Remove the last assistant message
    setMessages(prev => prev.slice(0, -1))
    // Rebuild context and resend
    const history = messages.slice(0, lastUserIdx).map(m => ({ role: m.role, content: m.content }))
    const fullMessage = buildFullMessage(lastUserMsg.content, lastUserMsg.attachedVacancy || null)

    setIsStreaming(true)
    setMessages(prev => [...prev, { role: 'assistant', content: '' }])

    const controller = new AbortController()
    abortRef.current = controller

    api.sendChatMessageStream(fullMessage, history, (token) => {
      setMessages(prev => {
        const updated = [...prev]
        const last = updated[updated.length - 1]
        if (last.role === 'assistant') {
          updated[updated.length - 1] = { ...last, content: last.content + token }
        }
        return updated
      })
      scrollToBottom()
    }, controller.signal).catch((err: any) => {
      if (err?.name === 'AbortError') return
      setMessages(prev => {
        const updated = [...prev]
        const last = updated[updated.length - 1]
        if (last.role === 'assistant' && last.content === '') {
          updated[updated.length - 1] = { ...last, content: ru ? 'Произошла ошибка. Попробуйте снова.' : 'An error occurred. Please try again.' }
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
      <Card className="flex-1 flex flex-col overflow-hidden rounded-none border-0">
        <ScrollArea className="flex-1 p-4 md:p-6" ref={scrollRef}>
          {messages.length === 0 ? (
            <div className="h-full flex flex-col items-center justify-center space-y-6 py-12">
              <div className="p-4 bg-primary/10 rounded-full">
                <Bot className="w-12 h-12 text-primary" />
              </div>
              <div className="text-center space-y-2">
                <h2 className="text-xl font-semibold">
                  {ru ? 'Привет' : 'Hello'}{user?.name ? `, ${user.name.split(' ')[0]}` : ''}!
                </h2>
                <p className="text-muted-foreground max-w-md">
                  {ru
                    ? 'Могу помочь с поиском вакансий, написанием сопроводительных писем и карьерными советами.'
                    : 'I can help with job search, writing cover letters, and career advice.'}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 w-full max-w-lg">
                {suggestions.map((s) => (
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
              {messages.map((msg, i) => (
                <div key={msg.id ?? `${msg.role}-${i}`} className={cn("flex gap-3", msg.role === 'user' && "flex-row-reverse")}>
                  <Avatar className="w-8 h-8 shrink-0 mt-1">
                    {msg.role === 'user' && user?.avatar_url ? (
                      <AvatarImage src={user.avatar_url} />
                    ) : null}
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
                      {msg.role === 'user' && msg.attachedVacancy && (
                        <div className="mb-2 p-2 rounded bg-primary-foreground/10 text-primary-foreground">
                          <div className="flex items-center gap-1.5 text-xs font-medium">
                            <Briefcase className="w-3 h-3" />
                            {msg.attachedVacancy.title}
                          </div>
                          <div className="text-xs opacity-80 mt-0.5">
                            {msg.attachedVacancy.company} · {msg.attachedVacancy.area}
                          </div>
                        </div>
                      )}
                      {msg.role === 'assistant' ? (
                        <div className="chat-markdown">
                          <ReactMarkdown remarkPlugins={[remarkGfm]}>
                            {msg.content}
                          </ReactMarkdown>
                          {isStreaming && i === messages.length - 1 && (
                            <span className="inline-block w-2 h-5 bg-primary/60 animate-pulse ml-0.5 -mb-1 rounded-sm" />
                          )}
                        </div>
                      ) : (
                        <div className="whitespace-pre-wrap break-words">{msg.content}</div>
                      )}
                    </div>
                    {msg.role === 'assistant' && i === messages.length - 1 && !isStreaming && msg.content && canRegenerate && (
                      <button
                        onClick={handleRegenerate}
                        className="flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground transition-colors px-1.5 py-1 rounded hover:bg-muted mt-1 self-start"
                        title={ru ? 'Перегенерировать' : 'Regenerate'}
                      >
                        <RefreshCw className="w-3 h-3" />
                        <span>{ru ? 'Попробовать ещё раз' : 'Try again'}</span>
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
            {attachedVacancy && (
              <AttachedVacancyBadge vacancy={attachedVacancy} onRemove={() => setAttachedVacancy(null)} ru={ru} />
            )}
            <form onSubmit={handleSubmit} className="flex gap-2">
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => setPickerOpen(true)}
                disabled={isStreaming}
                title={ru ? 'Прикрепить вакансию' : 'Attach vacancy'}
              >
                <Briefcase className="w-4 h-4" />
              </Button>
              <Textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && !e.shiftKey) {
                    e.preventDefault()
                    if (input.trim() && !isStreaming) handleSubmit(e)
                  }
                }}
                placeholder={
                  attachedVacancy
                    ? (ru ? 'Задайте вопрос об этой вакансии...' : 'Ask a question about this vacancy...')
                    : (ru ? 'Задайте вопрос о вакансиях, практике и карьере в строительстве...' : 'Ask about vacancies, internships and a construction career...')
                }
                disabled={isStreaming}
                rows={1}
                className="flex-1 resize-none min-h-0 max-h-[160px] self-end"
              />
              {isStreaming ? (
                <Button type="button" size="icon" variant="outline" onClick={handleStop} title={ru ? 'Остановить генерацию' : 'Stop generation'}>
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
      </Card>

      <VacancyPickerDialog
        open={pickerOpen}
        onClose={() => setPickerOpen(false)}
        onSelect={setAttachedVacancy}
        ru={ru}
      />
    </div>
  )
}
