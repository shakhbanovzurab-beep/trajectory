import { useEffect, useState, useRef, useCallback } from 'react'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Badge } from '@/src/components/ui/badge'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/src/components/ui/tabs'
import {
  Mail,
  Clock,
  CheckCircle,
  XCircle,
  MessageSquare,
  ArrowUpRight,
  ArrowDownLeft,
  Building2,
  Send,
  Maximize2,
  Minimize2,
  X,
  Trash2,
  Video,
} from 'lucide-react'
import { api } from '@/src/lib/api'
import { useWs, wsSend, setActiveChatInvitation, WsMessage, useWsNotifStore } from '@/src/lib/useWebSocket'
import { useAppStore } from '@/src/lib/store'
import { format } from 'date-fns'

interface CandidateInvitation {
  id: number
  vacancy_id: string
  vacancy_title: string | null
  vacancy_company: string | null
  employer_name: string | null
  company_name: string | null
  company_logo: string | null
  message: string | null
  status: string
  initiated_by: string
  meeting_room_id: string | null
  scheduled_at: string | null
  scheduled_end: string | null
  created_at: string | null
}

interface ChatMessage {
  id: number
  sender_id: string
  sender_name: string
  text: string
  is_read: boolean
  is_mine: boolean
  created_at: string | null
}

type TabValue = 'all' | 'received' | 'sent'

let optimisticId = -1

const notifBadge = (count: number) =>
  count > 0 ? (
    <span className="ml-1.5 flex items-center justify-center text-[10px] font-bold rounded-full min-w-[18px] h-[18px] px-1 bg-red-500 dark:bg-yellow-500 text-white dark:text-black animate-pulse">
      +{count}
    </span>
  ) : null

export default function Invitations() {
  const { language } = useAppStore()
  const ru = language === 'ru'

  const statusConfig: Record<string, { label: string; icon: typeof Clock; color: string }> = {
    pending: { label: ru ? 'Ожидает' : 'Pending', icon: Clock, color: 'text-yellow-500' },
    accepted: { label: ru ? 'Принято' : 'Accepted', icon: CheckCircle, color: 'text-green-500' },
    declined: { label: ru ? 'Отклонено' : 'Declined', icon: XCircle, color: 'text-red-500' },
    cancelled: { label: ru ? 'Отменено' : 'Cancelled', icon: XCircle, color: 'text-muted-foreground' },
  }

  const [st, setSt] = useState({
    invitations: [] as CandidateInvitation[], loading: true, tab: 'all' as TabValue, actionLoading: null as number | null,
    chatOpen: false, chatFullscreen: false, chatInvitation: null as CandidateInvitation | null,
    messages: [] as ChatMessage[], messagesLoading: false, newMessage: '',
  })
  // react-doctor-disable-next-line react-doctor/no-event-handler -- intentional effect (data load / livekit / auth / media / mount-only)
  const { invitations, loading, tab, actionLoading, chatOpen, chatFullscreen, chatInvitation, messages, messagesLoading, newMessage } = st
  const setInvitations = (v: CandidateInvitation[] | ((p: CandidateInvitation[]) => CandidateInvitation[])) => setSt(s => ({ ...s, invitations: typeof v === 'function' ? v(s.invitations) : v }))
  const setLoading = (v: boolean) => setSt(s => ({ ...s, loading: v }))
  const setTab = (v: TabValue) => setSt(s => ({ ...s, tab: v }))
  const setActionLoading = (v: number | null) => setSt(s => ({ ...s, actionLoading: v }))
  const setChatOpen = (v: boolean) => setSt(s => ({ ...s, chatOpen: v }))
  const setChatFullscreen = (v: boolean) => setSt(s => ({ ...s, chatFullscreen: v }))
  const setChatInvitation = (v: CandidateInvitation | null) => setSt(s => ({ ...s, chatInvitation: v }))
  const setMessages = (v: ChatMessage[] | ((p: ChatMessage[]) => ChatMessage[])) => setSt(s => ({ ...s, messages: typeof v === 'function' ? v(s.messages) : v }))
  const setMessagesLoading = (v: boolean) => setSt(s => ({ ...s, messagesLoading: v }))
  const setNewMessage = (v: string) => setSt(s => ({ ...s, newMessage: v }))
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLInputElement>(null)
  const { unreadInvitations, unreadMessages, reset: resetNotif } = useWsNotifStore()

  const loadInvitations = useCallback(() => {
    api.getMyInvitations()
      .then(setInvitations)
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  useEffect(() => {
    loadInvitations()
  }, [loadInvitations])

  // When on "all" or "received" tab — auto-clear invitation notifications
  useEffect(() => {
    if (tab === 'all' || tab === 'received') {
      if (unreadInvitations > 0) resetNotif('invitations')
    }
  }, [tab, unreadInvitations, resetNotif])

  const filtered = invitations.filter((inv) => {
    if (tab === 'received') return inv.initiated_by === 'employer'
    if (tab === 'sent') return inv.initiated_by === 'candidate'
    return true
  })

  const receivedCount = invitations.filter((i) => i.initiated_by === 'employer').length
  const sentCount = invitations.filter((i) => i.initiated_by === 'candidate').length

  const handleAccept = async (id: number) => {
    setActionLoading(id)
    try {
      await api.acceptInvitation(id)
      setInvitations((prev) =>
        prev.map((inv) => (inv.id === id ? { ...inv, status: 'accepted' } : inv))
      )
    } catch { /* ignore */ }
    setActionLoading(null)
  }

  const handleDecline = async (id: number) => {
    setActionLoading(id)
    try {
      await api.declineInvitation(id)
      setInvitations((prev) =>
        prev.map((inv) => (inv.id === id ? { ...inv, status: 'declined' } : inv))
      )
    } catch { /* ignore */ }
    setActionLoading(null)
  }

  const handleDelete = async (id: number) => {
    setActionLoading(id)
    try {
      await api.deleteInvitation(id)
      setInvitations((prev) => prev.filter((inv) => inv.id !== id))
    } catch { /* ignore */ }
    setActionLoading(null)
  }

  const openChat = async (inv: CandidateInvitation) => {
    setChatInvitation(inv)
    setChatOpen(true)
    setMessagesLoading(true)
    setMessages([])
    setActiveChatInvitation(inv.id)
    resetNotif('messages')
    try {
      const msgs = await api.getInvitationMessages(inv.id)
      setMessages(msgs)
    } catch { /* ignore */ }
    setMessagesLoading(false)
    setTimeout(() => inputRef.current?.focus(), 100)
  }

  const closeChat = () => {
    setChatOpen(false)
    setChatFullscreen(false)
    setActiveChatInvitation(null)
  }

  const sendMessage = () => {
    if (!newMessage.trim() || !chatInvitation) return
    const text = newMessage.trim()
    const tempMsg: ChatMessage = {
      id: optimisticId--,
      sender_id: '',
      sender_name: '',
      text,
      is_read: false,
      is_mine: true,
      created_at: new Date().toISOString(),
    }
    setMessages((prev) => [...prev, tempMsg])
    wsSend({ type: 'message', invitation_id: chatInvitation.id, text })
    setNewMessage('')
    inputRef.current?.focus()
  }

  // WebSocket handler
  const chatInvitationRef = useRef<CandidateInvitation | null>(null)
  chatInvitationRef.current = chatInvitation

  useWs(useCallback((msg: WsMessage) => {
    if (msg.type === 'new_message' && msg.message) {
      if (chatInvitationRef.current && msg.invitation_id === chatInvitationRef.current.id) {
        setMessages((prev) => {
          if (msg.message!.is_mine) {
            const withoutOptimistic = prev.filter((m) => m.id >= 0 || m.text !== msg.message!.text)
            if (withoutOptimistic.some((m) => m.id === msg.message!.id)) return withoutOptimistic
            return [...withoutOptimistic, msg.message as ChatMessage]
          }
          if (prev.some((m) => m.id === msg.message!.id)) return prev
          return [...prev, msg.message as ChatMessage]
        })
        wsSend({ type: 'read', invitation_id: msg.invitation_id })
      }
    }
    if (msg.type === 'invitation_update' && msg.invitation_id && msg.status) {
      setInvitations((prev) =>
        prev.map((inv) =>
          inv.id === msg.invitation_id ? { ...inv, status: msg.status! } : inv
        )
      )
    }
    if (msg.type === 'new_invitation') {
      loadInvitations()
    }
  }, [loadInvitations]))

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight
    }
  }, [messages])

  if (loading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full size-8 border-b-2 border-primary" />
      </div>
    )
  }

  const renderInvitation = (inv: CandidateInvitation) => {
    const config = statusConfig[inv.status] || statusConfig.pending
    const StatusIcon = config.icon
    const isReceived = inv.initiated_by === 'employer'
    const isPending = inv.status === 'pending'
    const canChat = inv.status === 'accepted' || inv.status === 'pending'

    return (
      <Card key={inv.id} className="hover:shadow-md transition-shadow">
        <CardHeader className="pb-2">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              {isReceived ? (
                <ArrowDownLeft className="size-4 text-purple-500" />
              ) : (
                <ArrowUpRight className="size-4 text-blue-500" />
              )}
              <CardTitle className="text-base">
                {inv.vacancy_title || (ru ? 'Вакансия' : 'Vacancy')}
              </CardTitle>
              <Badge variant="outline" className="text-xs">
                {isReceived ? (ru ? 'Приглашение' : 'Invitation') : (ru ? 'Ваш отклик' : 'Your application')}
              </Badge>
            </div>
            <div className="flex items-center gap-1.5">
              <StatusIcon className={`size-4 ${config.color}`} />
              <span className={`text-sm font-medium ${config.color}`}>{config.label}</span>
            </div>
          </div>
        </CardHeader>
        <CardContent>
          <div className="flex flex-wrap gap-4 text-sm text-muted-foreground">
            <span className="flex items-center gap-1">
              <Building2 className="size-3.5" />
              {inv.company_name || inv.vacancy_company || (ru ? 'Компания' : 'Company')}
            </span>
            {inv.created_at && (
              <span>{format(new Date(inv.created_at), 'dd.MM.yy HH:mm')}</span>
            )}
          </div>
          {inv.scheduled_at && (
            <div className="flex items-center gap-2 mt-2 text-sm">
              <Clock className="size-3.5 text-muted-foreground" />
              <span className="font-medium">
                {format(new Date(inv.scheduled_at), 'dd.MM.yy HH:mm')}
                {inv.scheduled_end && ` — ${format(new Date(inv.scheduled_end), 'HH:mm')}`}
              </span>
              {inv.meeting_room_id && (
                <span className="flex items-center gap-1 text-muted-foreground">
                  <Video className="size-3.5" /> {ru ? 'Видеовстреча' : 'Video meeting'}
                </span>
              )}
            </div>
          )}
          {inv.message && (
            <p className="text-sm text-muted-foreground mt-2 bg-muted/50 p-3 rounded-md">
              {inv.message}
            </p>
          )}
          <div className="flex items-center gap-2 mt-3">
            {isReceived && isPending && (
              <>
                <Button size="sm" onClick={() => handleAccept(inv.id)} disabled={actionLoading === inv.id}>
                  <CheckCircle className="size-4 mr-1" /> {ru ? 'Принять' : 'Accept'}
                </Button>
                <Button size="sm" variant="outline" onClick={() => handleDecline(inv.id)} disabled={actionLoading === inv.id}>
                  <XCircle className="size-4 mr-1" /> {ru ? 'Отклонить' : 'Decline'}
                </Button>
              </>
            )}
            {canChat && (
              <Button size="sm" variant="ghost" onClick={() => openChat(inv)}>
                <MessageSquare className="size-4 mr-1" /> {ru ? 'Чат' : 'Chat'}
                {unreadMessages > 0 && notifBadge(unreadMessages)}
              </Button>
            )}
            {inv.meeting_room_id && inv.status === 'accepted' && (
              <Button size="sm" variant="outline" onClick={() => window.open(`/meeting/${inv.meeting_room_id}`, '_blank', 'noopener,noreferrer')}>
                <Video className="size-4 mr-1" /> {ru ? 'Присоединиться к встрече' : 'Join meeting'}
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              className="text-muted-foreground hover:text-destructive ml-auto"
              onClick={() => handleDelete(inv.id)}
              disabled={actionLoading === inv.id}
            >
              <Trash2 className="size-4" />
            </Button>
          </div>
        </CardContent>
      </Card>
    )
  }

  const chatStatusConfig = chatInvitation ? statusConfig[chatInvitation.status] : null
  const chatPartnerName = chatInvitation?.company_name || chatInvitation?.vacancy_company || chatInvitation?.employer_name || (ru ? 'Работодатель' : 'Employer')

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-3">
        <h1 className="text-2xl font-bold">{ru ? 'Приглашения' : 'Invitations'}</h1>
        <Badge variant="secondary">{invitations.length}</Badge>
      </div>

      <Tabs value={tab} onValueChange={(v) => setTab(v as TabValue)}>
        <TabsList>
          <TabsTrigger value="all">
            {ru ? 'Все' : 'All'} <Badge variant="secondary" className="ml-1.5 text-xs">{invitations.length}</Badge>
          </TabsTrigger>
          <TabsTrigger value="received">
            {ru ? 'Приглашения' : 'Invitations'} <Badge variant="secondary" className="ml-1.5 text-xs">{receivedCount}</Badge>
            {unreadInvitations > 0 && notifBadge(unreadInvitations)}
          </TabsTrigger>
          <TabsTrigger value="sent">
            {ru ? 'Мои отклики' : 'My applications'} <Badge variant="secondary" className="ml-1.5 text-xs">{sentCount}</Badge>
          </TabsTrigger>
        </TabsList>

        <TabsContent value={tab} className="mt-4">
          {filtered.length === 0 ? (
            <Card>
              <CardContent className="py-12 text-center text-muted-foreground">
                <Mail className="size-12 mx-auto mb-4 opacity-50" />
                <p>
                  {tab === 'received' && (ru ? 'Пока нет приглашений от работодателей' : 'No invitations from employers yet')}
                  {tab === 'sent' && (ru ? 'Вы ещё не откликались на вакансии' : 'You have not applied to any vacancies yet')}
                  {tab === 'all' && (ru ? 'Нет приглашений и откликов' : 'No invitations or applications')}
                </p>
              </CardContent>
            </Card>
          ) : (
            <div className="grid gap-4">
              {filtered.map(renderInvitation)}
            </div>
          )}
        </TabsContent>
      </Tabs>

      {/* Chat panel — fixed div, NOT Dialog */}
      {chatOpen && (
        <>
          {!chatFullscreen && <div role="presentation" className="fixed inset-0 z-40 bg-black/40" onClick={closeChat} onKeyDown={(e) => e.key === 'Escape' && closeChat()} />}
          <div
            className={
              chatFullscreen
                ? 'fixed inset-0 z-50 bg-background flex flex-col'
                : 'fixed z-50 right-6 bottom-6 w-[520px] h-[640px] bg-background rounded-xl border shadow-2xl flex flex-col overflow-hidden'
            }
          >
            {/* Header */}
            <div className="flex items-center justify-between px-4 py-3 border-b bg-muted/30 shrink-0">
              <div className="flex items-center gap-3 min-w-0">
                <div className="size-9 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                  <Building2 className="size-5 text-primary" />
                </div>
                <div className="min-w-0">
                  <h3 className="font-semibold text-sm truncate">{chatPartnerName}</h3>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    <span className="truncate">{chatInvitation?.vacancy_title}</span>
                    {chatStatusConfig && (
                      <>
                        <span>·</span>
                        <span className={chatStatusConfig.color}>{chatStatusConfig.label}</span>
                      </>
                    )}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-1 shrink-0">
                <Button variant="ghost" size="icon" className="size-8" onClick={() => setChatFullscreen(!chatFullscreen)}>
                  {chatFullscreen ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}
                </Button>
                <Button variant="ghost" size="icon" className="size-8" onClick={closeChat}>
                  <X className="size-4" />
                </Button>
              </div>
            </div>

            {/* Messages */}
            <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-3">
              {messagesLoading ? (
                <div className="flex items-center justify-center h-full">
                  <div className="animate-spin rounded-full size-6 border-b-2 border-primary" />
                </div>
              ) : messages.length === 0 ? (
                <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
                  <MessageSquare className="size-10 mb-3 opacity-30" />
                  <p className="text-sm">{ru ? 'Начните диалог — напишите сообщение' : 'Start the conversation — send a message'}</p>
                </div>
              ) : (
                messages.map((msg, i) => {
                  const showDate = i === 0 || (
                    msg.created_at && messages[i - 1]?.created_at &&
                    new Date(msg.created_at).toDateString() !== new Date(messages[i - 1].created_at!).toDateString()
                  )
                  return (
                    <div key={msg.id}>
                      {showDate && msg.created_at && (
                        <div className="text-center my-3">
                          <span className="text-xs text-muted-foreground bg-muted px-3 py-1 rounded-full">
                            {format(new Date(msg.created_at), 'dd.MM.yyyy')}
                          </span>
                        </div>
                      )}
                      <div className={`flex ${msg.is_mine ? 'justify-end' : 'justify-start'}`}>
                        <div className={`max-w-[75%] rounded-2xl px-4 py-2.5 text-sm ${
                          msg.is_mine ? 'bg-primary text-primary-foreground rounded-br-md' : 'bg-muted rounded-bl-md'
                        } ${msg.id < 0 ? 'opacity-60' : ''}`}>
                          {!msg.is_mine && <p className="text-xs font-semibold mb-1 opacity-70">{msg.sender_name}</p>}
                          <p className="whitespace-pre-wrap leading-relaxed">{msg.text}</p>
                          <div className={`flex items-center gap-1.5 mt-1 ${msg.is_mine ? 'justify-end' : ''}`}>
                            {msg.created_at && (
                              <span className={`text-[11px] ${msg.is_mine ? 'opacity-70' : 'text-muted-foreground'}`}>
                                {format(new Date(msg.created_at), 'HH:mm')}
                              </span>
                            )}
                          </div>
                        </div>
                      </div>
                    </div>
                  )
                })
              )}
            </div>

            {/* Input */}
            <div className="px-4 py-3 border-t bg-background shrink-0">
              <div className="flex gap-2">
                <Input
                  ref={inputRef}
                  placeholder={ru ? 'Введите сообщение...' : 'Type a message...'}
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage() } }}
                  className="bg-muted/50 border-none"
                />
                <Button onClick={sendMessage} disabled={!newMessage.trim()} size="icon" className="shrink-0">
                  <Send className="size-4" />
                </Button>
              </div>
            </div>
          </div>
        </>
      )}
    </div>
  )
}
