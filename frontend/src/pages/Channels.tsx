import { useState, useEffect, useRef, useCallback, memo, useMemo } from 'react'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { GroupedVirtuoso } from 'react-virtuoso'
import { api, ChannelInfo, ChannelMessageData } from '@/src/lib/api'
import { useAppStore } from '@/src/lib/store'
import { ProLockedView } from '@/src/components/ProGate'
import { isProUser } from '@/src/components/ProGate.utils'
import { useWs, useWsNotifStore, setActiveChannel, WsMessage } from '@/src/lib/useWebSocket'
import { useChatCache } from '@/src/lib/chatCache'
import { deleteChannelMessage } from '@/src/lib/chatDbSync'
import { Avatar, AvatarFallback, AvatarImage } from '@/src/components/ui/avatar'
import { Button } from '@/src/components/ui/button'
import { Badge } from '@/src/components/ui/badge'
import { DoubleCheckIcon } from '@/src/components/ui/DoubleCheckIcon'
import { cn } from '@/src/lib/utils'
import { toast } from 'sonner'
import {
  Brain, Building2, Landmark, HardHat, Route, Wrench, Cpu, FlaskConical, Map as MapIcon,
  Hash, Send, Smile, X, Reply, Trash2, Users,
  FileText, Image as ImageIcon, Download, ChevronDown, Megaphone, Lock, Plus,
  Mic, Video, Copy, SmilePlus, Languages, Pencil, Check, ChevronLeft, Bot,
  Camera, File, BarChart3, Briefcase, MapPin, Loader2,
  Search, MoreVertical, Info, BellOff, Bell, Radio,
} from 'lucide-react'
import Picker from '@emoji-mart/react'
import emojiData from '@emoji-mart/data'
import emojiI18nRu from '@emoji-mart/data/i18n/ru.json'
import { VoiceRecorder } from '@/src/components/channels/VoiceRecorder'
import { VoiceMessageBubble } from '@/src/components/channels/VoiceMessageBubble'
import { VideoNoteRecorder } from '@/src/components/channels/VideoNoteRecorder'
import { VideoNoteBubble } from '@/src/components/channels/VideoNoteBubble'
import VacancyPickerModal from '@/src/components/channels/VacancyPickerModal'
import VacancyCard from '@/src/components/channels/VacancyCard'
import { decodeVacancyCard, encodeVacancyCard, type VacancyCardData } from '@/src/components/channels/VacancyCard.codec'
import PollCard from '@/src/components/channels/PollCard'
import { decodePoll, encodePoll } from '@/src/components/channels/PollCard.codec'
import LocationCard from '@/src/components/channels/LocationCard'
import { decodeLocation, encodeLocation } from '@/src/components/channels/LocationCard.codec'
import BroadcastCard from '@/src/components/channels/BroadcastCard'
import { decodeBroadcast, OPEN_BROADCAST_EVENT } from '@/src/components/channels/BroadcastCard.codec'
import PollCreateModal from '@/src/components/channels/PollCreateModal'
import LocationPickerModal from '@/src/components/channels/LocationPickerModal'
import MediaViewer from '@/src/components/channels/MediaViewer'
import { LiveStreamBar, LiveStreamPanel } from '@/src/components/channels/livestream'
import type { LiveStreamSession } from '@/src/lib/api'
import { MarkdownMessage } from '@/src/components/channels/MarkdownMessage'
import { hasMarkdown } from '@/src/components/channels/markdownUtils'
import MessageBody from '@/src/components/channels/MessageBody'
import MentionInput from '@/src/components/channels/MentionInput'

const DIRECTION_ICONS: Record<string, typeof Brain> = {
  announcements: Megaphone,
  general: Hash,
  dir_architecture: Building2,
  dir_urban_planning: MapIcon,
  dir_restoration: Landmark,
  dir_construction: HardHat,
  dir_transport: Route,
  dir_engineering: Wrench,
  dir_digital: Cpu,
  dir_materials: FlaskConical,
}

function formatPreview(text: string | null | undefined, ru = true): string {
  if (!text) return ''
  if (text.startsWith('__VACANCY__')) return ru ? '💼 Вакансия' : '💼 Vacancy'
  if (text.startsWith('__POLL__')) return ru ? '📊 Опрос' : '📊 Poll'
  if (text.startsWith('__LOCATION__')) return ru ? '📍 Местоположение' : '📍 Location'
  if (text.startsWith('__BROADCAST__')) return ru ? '📅 Запланирована трансляция' : '📅 Scheduled broadcast'
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/`(.+?)`/g, '$1')
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\[(.+?)\]\(.+?\)/g, '$1')
}

const _markReadTimers: Record<string, ReturnType<typeof setTimeout>> = {}

function scheduleMarkChannelRead(slug: string) {
  if (_markReadTimers[slug]) clearTimeout(_markReadTimers[slug])
  _markReadTimers[slug] = setTimeout(() => {
    api.markChannelRead(slug).catch(() => {})
    delete _markReadTimers[slug]
  }, 500)
}

function formatTime(dateStr: string | null) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  return d.toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })
}

const ALLOWED_MIME = new Set([
  'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/bmp',
  'application/pdf',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'text/plain', 'text/csv',
  'audio/mpeg', 'audio/wav', 'audio/ogg', 'audio/mp4', 'audio/flac', 'audio/aac',
  'video/mp4', 'video/webm', 'video/quicktime',
  'application/zip',
])

const ALLOWED_ACCEPT = [
  'image/jpeg,image/png,image/gif,image/webp,image/bmp',
  'application/pdf',
  '.doc,.docx,.xls,.xlsx,.ppt,.pptx',
  'text/plain,text/csv',
  'audio/mpeg,audio/wav,audio/ogg,audio/mp4,audio/flac,audio/aac',
  'video/mp4,video/webm,video/quicktime',
  'application/zip',
].join(',')

function isImageMime(type: string) { return type.startsWith('image/') }

function formatDate(dateStr: string | null, lang: string = 'ru') {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  const today = new Date()
  if (d.toDateString() === today.toDateString()) return lang === 'ru' ? 'Сегодня' : 'Today'
  const yesterday = new Date(today)
  yesterday.setDate(yesterday.getDate() - 1)
  if (d.toDateString() === yesterday.toDateString()) return lang === 'ru' ? 'Вчера' : 'Yesterday'
  return d.toLocaleDateString(lang === 'ru' ? 'ru' : 'en', { day: 'numeric', month: 'long' })
}

function groupMessagesByDate(messages: ChannelMessageData[], lang: string = 'ru') {
  const groups: { date: string; messages: ChannelMessageData[] }[] = []
  let currentDate = ''
  for (const msg of messages) {
    const date = formatDate(msg.created_at, lang)
    if (date !== currentDate) {
      currentDate = date
      groups.push({ date, messages: [msg] })
    } else {
      groups[groups.length - 1].messages.push(msg)
    }
  }
  return groups
}

function isImageFile(contentType: string | null) {
  return contentType?.startsWith('image/') ?? false
}

function isVideoFile(contentType: string | null) {
  return contentType?.startsWith('video/') ?? false
}

function formatFileSize(bytes: number | null) {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`
}

// ---------- Channel List ----------

function ChannelList({
  channels,
  activeSlug,
  onSelect,
}: {
  channels: ChannelInfo[]
  activeSlug: string | null
  onSelect: (slug: string) => void
}) {
  const { language } = useAppStore()
  const { unreadChannels } = useWsNotifStore()

  return (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b">
        <h2 className="font-bold text-lg">{language === 'ru' ? 'Сообщество' : 'Community'}</h2>
        <p className="text-xs text-muted-foreground mt-1">
          {language === 'ru' ? 'Общайтесь с коллегами по направлению' : 'Chat with peers in your field'}
        </p>
      </div>
      <div className="flex-1 overflow-y-auto">
        {channels.map((ch) => {
          const Icon = DIRECTION_ICONS[ch.slug] || Hash
          const isActive = ch.slug === activeSlug
          const unread = unreadChannels[ch.slug] || 0
          return (
            <button type="button"
              key={ch.slug}
              onClick={() => onSelect(ch.slug)}
              className={cn(
                "w-full flex items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/50",
                isActive && "bg-accent"
              )}
            >
              <div className={cn(
                "size-10 rounded-lg flex items-center justify-center shrink-0",
                isActive ? "bg-primary text-primary-foreground" : "bg-muted"
              )}>
                <Icon className="size-5" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <span className={cn("font-medium text-sm truncate flex items-center gap-1", isActive && "text-foreground")}>
                    {ch.name}
                    {ch.admin_only && <Lock className="size-3 opacity-50 shrink-0" />}
                  </span>
                  {ch.last_message_at && (
                    <span className="text-[10px] text-muted-foreground shrink-0 ml-2">
                      {formatTime(ch.last_message_at)}
                    </span>
                  )}
                </div>
                <div className="flex items-center justify-between mt-0.5">
                  <p className="text-xs text-muted-foreground truncate">
                    {formatPreview(ch.last_message) || (language === 'ru' ? 'Нет сообщений' : 'No messages')}
                  </p>
                  {unread > 0 && (
                    <Badge className="ml-2 h-5 min-w-[20px] px-1.5 text-[10px] bg-primary">
                      {unread > 99 ? '99+' : unread}
                    </Badge>
                  )}
                </div>
              </div>
            </button>
          )
        })}
      </div>
    </div>
  )
}

// ---------- Message Bubble ----------

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😥', '🙏', '🔥']

type EmojiAnchor = { x: number; top: number; bottom: number }

const EMOJI_PICKER_W = 352
const EMOJI_PICKER_H = 435

// Position the emoji picker next to the trigger, clamped inside the viewport.
function emojiPickerStyle(a: EmojiAnchor): { left: number; top: number } {
  const gap = 8
  const left = Math.min(Math.max(gap, a.x), window.innerWidth - EMOJI_PICKER_W - gap)
  const above = a.top - EMOJI_PICKER_H - gap
  const below = a.bottom + gap
  const top = above >= gap ? above : Math.min(below, window.innerHeight - EMOJI_PICKER_H - gap)
  return { left, top: Math.max(gap, top) }
}

function ContextMenu({
  x, y, msg, canPost, language,
  onReply, onDelete, onCopy, onTranslate, onEdit, onRetractVote, onClose,
}: {
  x: number; y: number
  msg: ChannelMessageData
  canPost: boolean
  language: string
  onReply: () => void
  onDelete: () => void
  onCopy: () => void
  onTranslate: () => void
  onEdit: () => void
  onRetractVote?: () => void
  onClose: () => void
}) {
  const menuRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const handleClick = (e: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(e.target as Node)) onClose()
    }
    document.addEventListener('mousedown', handleClick)
    document.addEventListener('touchstart', handleClick as any, { passive: true })
    return () => {
      document.removeEventListener('mousedown', handleClick)
      document.removeEventListener('touchstart', handleClick as any)
    }
  }, [onClose])

  const isPoll = !!msg.text?.startsWith('__POLL__')
  const isVacancy = !!msg.text?.startsWith('__VACANCY__')
  const isLocation = !!msg.text?.startsWith('__LOCATION__')
  const isBroadcast = !!msg.text?.startsWith('__BROADCAST__')
  const isSpecial = isPoll || isVacancy || isLocation || isBroadcast
  const isVoice = msg.message_type === 'voice'
  const isVideoNote = msg.message_type === 'video_note'
  const hasTextContent = !!msg.text && !isSpecial
  const canTranslate = hasTextContent || isVoice || isVideoNote

  const clampedX = Math.min(x, window.innerWidth - 200)
  const clampedY = Math.min(y, window.innerHeight - 250)
  const style = { position: 'fixed' as const, left: Math.max(8, clampedX), top: Math.max(8, clampedY), zIndex: 100 }

  return (
    <div ref={menuRef} style={style} className="bg-card border rounded-xl shadow-xl py-1.5 min-w-[180px] animate-in zoom-in-95 duration-100">
      {canPost && (
        <button type="button" onClick={() => { onReply(); onClose() }} className="w-full flex items-center gap-3 px-4 py-2 text-sm hover:bg-accent transition-colors">
          <Reply className="size-4 text-muted-foreground" />
          {language === 'ru' ? 'Ответить' : 'Reply'}
        </button>
      )}
      {canTranslate && (
        <button type="button" onClick={() => { onTranslate(); onClose() }} className="w-full flex items-center gap-3 px-4 py-2 text-sm hover:bg-accent transition-colors">
          <Languages className="size-4 text-muted-foreground" />
          {msg._translated
            ? (language === 'ru' ? 'Показать оригинал' : 'Show original')
            : (language === 'ru' ? 'Перевести' : 'Translate')
          }
        </button>
      )}
      {hasTextContent && (
        <button type="button" onClick={() => { onCopy(); onClose() }} className="w-full flex items-center gap-3 px-4 py-2 text-sm hover:bg-accent transition-colors">
          <Copy className="size-4 text-muted-foreground" />
          {language === 'ru' ? 'Копировать текст' : 'Copy text'}
        </button>
      )}
      {msg.is_mine && hasTextContent && (
        <button type="button" onClick={() => { onEdit(); onClose() }} className="w-full flex items-center gap-3 px-4 py-2 text-sm hover:bg-accent transition-colors">
          <Pencil className="size-4 text-muted-foreground" />
          {language === 'ru' ? 'Редактировать' : 'Edit'}
        </button>
      )}
      {isPoll && onRetractVote && (
        <button type="button" onClick={() => { onRetractVote(); onClose() }} className="w-full flex items-center gap-3 px-4 py-2 text-sm hover:bg-accent transition-colors text-orange-500">
          <BarChart3 className="size-4" />
          {language === 'ru' ? 'Отозвать голос' : 'Retract vote'}
        </button>
      )}
      {msg.is_mine && (
        <>
          <div className="border-t my-1" />
          <button type="button" onClick={() => { onDelete(); onClose() }} className="w-full flex items-center gap-3 px-4 py-2 text-sm hover:bg-accent transition-colors text-destructive">
            <Trash2 className="size-4" />
            {language === 'ru' ? 'Удалить' : 'Delete'}
          </button>
        </>
      )}
    </div>
  )
}

const MessageBubble = memo(function MessageBubble({
  msg,
  canPost = true,
  onReaction,
  onReply,
  onDelete,
  onTranscribe,
  onTranslate,
  onEdit,
  onRetractVote,
  onTagClick,
  onMediaOpen,
}: {
  msg: ChannelMessageData
  canPost?: boolean
  onReaction: (msgId: number, emoji: string, reacted: boolean) => void
  onReply: (msg: ChannelMessageData) => void
  onDelete: (msgId: number) => void
  onTranscribe: (msgId: number) => void
  onTranslate: (msgId: number) => void
  onEdit: (msgId: number, newText: string) => void
  onRetractVote?: (msgId: number) => void
  onTagClick?: (tag: string) => void
  onMediaOpen?: (media: { url: string; type: 'image' | 'video'; name?: string }) => void
}) {
  const { language, theme, user } = useAppStore()
  const currentUserId = user?.id || null
  const navigate = useNavigate()
  const [bs, setBs] = useState({
    showEmojiPicker: false, showReactions: false, hovered: false,
    showTranscription: false, ctxMenu: null as { x: number; y: number } | null,
    isEditing: false, editText: '',
    emojiAnchor: null as EmojiAnchor | null,
  })
  const { showEmojiPicker, showReactions, hovered, showTranscription, ctxMenu, isEditing, editText, emojiAnchor } = bs
  const setShowEmojiPicker = (v: boolean) => setBs(s => ({ ...s, showEmojiPicker: v }))
  const openEmojiPicker = (el: HTMLElement) => {
    const r = el.getBoundingClientRect()
    setBs(s => ({ ...s, showEmojiPicker: true, showReactions: false, emojiAnchor: { x: r.left, top: r.top, bottom: r.bottom } }))
  }
  const setShowReactions = (v: boolean) => setBs(s => ({ ...s, showReactions: v }))
  const setHovered = (v: boolean) => setBs(s => ({ ...s, hovered: v }))
  const setShowTranscription = (v: boolean) => setBs(s => ({ ...s, showTranscription: v }))
  const setCtxMenu = (v: { x: number; y: number } | null) => setBs(s => ({ ...s, ctxMenu: v }))
  const setIsEditing = (v: boolean) => setBs(s => ({ ...s, isEditing: v }))
  const setEditText = (v: string) => setBs(s => ({ ...s, editText: v }))
  const editRef = useRef<HTMLTextAreaElement>(null)
  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const touchMoved = useRef(false)

  const handleContextMenu = (e: React.MouseEvent) => {
    e.preventDefault()
    setCtxMenu({ x: e.clientX, y: e.clientY })
  }

  const handleTouchStart = (e: globalThis.TouchEvent | import('react').TouchEvent<HTMLDivElement>) => {
    touchMoved.current = false
    const touch = e.touches[0]
    longPressTimer.current = setTimeout(() => {
      if (!touchMoved.current) {
        // Prevent text selection that may have started
        window.getSelection()?.removeAllRanges()
        setCtxMenu({ x: touch.clientX, y: touch.clientY })
      }
    }, 400)
  }

  const handleTouchMove = () => {
    touchMoved.current = true
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current)
      longPressTimer.current = null
    }
  }

  const handleTouchEnd = () => {
    if (longPressTimer.current) {
      clearTimeout(longPressTimer.current)
      longPressTimer.current = null
    }
  }

  const startEditing = () => {
    if (!msg.text) return
    setEditText(msg.text)
    setIsEditing(true)
    setTimeout(() => editRef.current?.focus(), 0)
  }

  const confirmEdit = () => {
    const trimmed = editText.trim()
    if (trimmed && trimmed !== msg.text) {
      onEdit(msg.id, trimmed)
    }
    setIsEditing(false)
  }

  const cancelEdit = () => {
    setIsEditing(false)
  }

  const handleEditKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      confirmEdit()
    }
    if (e.key === 'Escape') {
      cancelEdit()
    }
  }

  const handleCopyText = () => {
    if (msg.text) navigator.clipboard.writeText(msg.text).catch(() => {})
  }

  const initials = msg.sender_name
    .split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)

  const isTrajectory = msg.sender_id === 'trajectory-official'
  const isBot = msg.sender_id?.startsWith('bot:') ?? false
  const isVoice = msg.message_type === 'voice'
  const isVideoNote = msg.message_type === 'video_note'

  // Video notes render without the bubble wrapper
  if (isVideoNote) {
    return (
      <div
        id={`ch-msg-${msg.id}`}
        className={cn("flex gap-2.5 group px-4 py-1 hover:bg-muted/30 transition-colors select-none", msg.is_mine && "flex-row-reverse")}
        style={{ WebkitTouchCallout: 'none' } as any}
        onMouseEnter={() => setHovered(true)}
        onMouseLeave={() => setHovered(false)}
        onContextMenu={handleContextMenu}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {ctxMenu && (
          <ContextMenu x={ctxMenu.x} y={ctxMenu.y} msg={msg} canPost={canPost} language={language}
            onReply={() => onReply(msg)} onDelete={() => onDelete(msg.id)} onCopy={handleCopyText}
            onTranslate={() => onTranslate(msg.id)} onEdit={startEditing}
            onRetractVote={onRetractVote ? () => onRetractVote(msg.id) : undefined}
            onClose={() => setCtxMenu(null)} />
        )}
        {!msg.is_mine && (
          <Avatar className="size-8 mt-1 shrink-0">
            {isTrajectory ? (
              <AvatarFallback className="bg-gray-950"><img src="/favicon.svg" alt="Траектория" className="size-5" /></AvatarFallback>
            ) : isBot ? (
              <AvatarFallback className="text-[10px] bg-violet-500/20 text-violet-500"><Bot className="size-4" /></AvatarFallback>
            ) : (
              <>
                {msg.sender_avatar && <AvatarImage src={msg.sender_avatar} />}
                <AvatarFallback className="text-[10px]">{initials}</AvatarFallback>
              </>
            )}
          </Avatar>
        )}
        <div className={cn("relative", msg.is_mine && "items-end")}>
          {!msg.is_mine && (
            <span className="text-xs font-medium text-primary mb-0.5 flex items-center gap-1">
              <button type="button" className="cursor-pointer hover:underline" onClick={(e) => { e.stopPropagation(); if (!isBot && !isTrajectory) navigate(`/messages/${msg.sender_id}`) }}>{msg.sender_name}</button>
              {isTrajectory && <Badge className="text-[9px] px-1 py-0 h-4 bg-primary/20 text-primary border-0">admin</Badge>}
              {isBot && <Badge className="text-[9px] px-1 py-0 h-4 bg-violet-500/20 text-violet-600 border-0">Bot</Badge>}
            </span>
          )}
          <div className="relative">
            <VideoNoteBubble
              videoUrl={msg.file_url || ''}
              duration={msg.duration || 0}
              thumbnail={msg.thumbnail_url}
              isOwn={msg.is_mine}
              transcription={showTranscription ? msg.transcription : null}
              isTranscribing={msg._isTranscribing}
              isTranslating={msg._isTranslating}
              onTranscribe={() => {
                if (msg.transcription) {
                  setShowTranscription(!showTranscription)
                } else {
                  setShowTranscription(true)
                  onTranscribe(msg.id)
                }
              }}
            />
            {msg._uploading && (
              <div className="absolute inset-0 flex items-center justify-center bg-gray-950/30 rounded-full">
                <Loader2 className="size-8 text-white animate-spin" />
              </div>
            )}
          </div>
          {msg._isTranslating && (
            <div className="max-w-[250px] px-2 py-1.5 rounded-xl bg-muted/50 mt-1">
              <div className="flex items-center gap-1.5">
                <div className="size-3 rounded-full border-2 border-primary border-t-transparent animate-spin" />
                <span className="text-[11px] italic text-muted-foreground">{language === 'ru' ? 'Перевод...' : 'Translating...'}</span>
              </div>
            </div>
          )}
          {msg._translated && msg._translatedText && !msg._isTranslating && (
            <div className="max-w-[250px] px-2 py-1.5 rounded-xl bg-muted/50 mt-1">
              <p className="text-[12px] leading-relaxed text-foreground/70">{msg._translatedText}</p>
              <p className="text-[10px] italic text-muted-foreground mt-0.5">{language === 'ru' ? 'переведено' : 'translated'}</p>
            </div>
          )}
          <p className={cn("text-[10px] mt-0.5 px-1 flex items-center gap-0.5", msg.is_mine ? "justify-end text-muted-foreground" : "text-muted-foreground")}>
            {formatTime(msg.created_at)}
            {msg.is_mine && !msg._uploading && <DoubleCheckIcon className="w-3.5 h-3" />}
          </p>

          {/* Smiley button on hover → opens reaction picker */}
          {hovered && !showReactions && (
            <div className={cn("absolute z-20", msg.is_mine ? "-left-9" : "-right-9")} style={{ top: '50%', transform: 'translateY(-50%)' }}>
              <button type="button"
                onClick={() => setShowReactions(true)}
                className="size-7 rounded-full bg-card border shadow-md flex items-center justify-center hover:bg-accent transition-colors"
              >
                <SmilePlus className="size-4 text-muted-foreground" />
              </button>
            </div>
          )}
          {showReactions && <button type="button" aria-label="Закрыть" className="fixed inset-0 z-40 cursor-default" onClick={() => setShowReactions(false)} />}
          {showReactions && (
            <div className={cn(
              "absolute z-50 -top-10 flex items-center gap-0.5 bg-card border rounded-full shadow-lg px-1.5 py-1",
              msg.is_mine ? "right-0" : "left-0"
            )}>
              {QUICK_REACTIONS.map((emoji) => (
                <button type="button" key={emoji} onClick={() => { onReaction(msg.id, emoji, false); setShowReactions(false); setHovered(false) }} className="text-lg hover:scale-125 transition-transform px-0.5">{emoji}</button>
              ))}
              <div className="w-px h-5 bg-border mx-0.5" />
              <button type="button" onClick={e => openEmojiPicker(e.currentTarget)} className="size-7 flex items-center justify-center rounded-full hover:bg-muted"><Plus className="size-4 text-muted-foreground" /></button>
            </div>
          )}
          {showEmojiPicker && emojiAnchor && (
            <>
              <button type="button" aria-label="Закрыть" className="fixed inset-0 z-50 cursor-default" onClick={() => { setShowEmojiPicker(false); setHovered(false) }} />
              <dialog open className="fixed z-50" style={emojiPickerStyle(emojiAnchor)}>
                <Picker data={emojiData} i18n={language === 'ru' ? emojiI18nRu : undefined} onEmojiSelect={(e: any) => { onReaction(msg.id, e.native, false); setShowEmojiPicker(false); setShowReactions(false); setHovered(false) }} theme={theme} locale={language === 'ru' ? 'ru' : 'en'} previewPosition="none" skinTonePosition="none" maxFrequentRows={1} perLine={8} />
              </dialog>
            </>
          )}
          {msg.reactions.length > 0 && (
            <div className={cn("flex flex-wrap gap-1 mt-1", msg.is_mine && "justify-end")}>
              {msg.reactions.map((r) => (
                <button type="button" key={r.emoji} onClick={() => onReaction(msg.id, r.emoji, r.reacted)} className={cn("inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-xs border transition-colors", r.reacted ? "bg-primary/10 border-primary/30 text-primary" : "bg-muted border-transparent hover:border-border")}>
                  <span>{r.emoji}</span><span className="text-[10px] font-medium">{r.count}</span>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    )
  }

  return (
    <div
      id={`ch-msg-${msg.id}`}
      className={cn("flex gap-2.5 group px-4 py-1 hover:bg-muted/30 transition-colors select-none", msg.is_mine && "flex-row-reverse")}
      style={{ WebkitTouchCallout: 'none' } as any}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      onContextMenu={handleContextMenu}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      {ctxMenu && (
        <ContextMenu x={ctxMenu.x} y={ctxMenu.y} msg={msg} canPost={canPost} language={language}
          onReply={() => onReply(msg)} onDelete={() => onDelete(msg.id)} onCopy={handleCopyText}
          onTranslate={() => onTranslate(msg.id)} onEdit={() => msg.text && onEdit(msg.id, msg.text)}
          onRetractVote={onRetractVote ? () => onRetractVote(msg.id) : undefined}
          onClose={() => setCtxMenu(null)} />
      )}
      {!msg.is_mine && (
        <Avatar className="size-8 mt-1 shrink-0">
          {isTrajectory ? (
            <AvatarFallback className="bg-gray-950"><img src="/favicon.svg" alt="Траектория" className="size-5" /></AvatarFallback>
          ) : isBot ? (
            <AvatarFallback className="text-[10px] bg-violet-500/20 text-violet-500"><Bot className="size-4" /></AvatarFallback>
          ) : (
            <>
              {msg.sender_avatar && <AvatarImage src={msg.sender_avatar} />}
              <AvatarFallback className="text-[10px]">{initials}</AvatarFallback>
            </>
          )}
        </Avatar>
      )}
      <div className={cn("max-w-[70%] min-w-[120px]", msg.is_mine && "items-end")}>
        {!msg.is_mine && (
          <span className="text-xs font-medium text-primary mb-0.5 flex items-center gap-1">
            <button type="button" className="cursor-pointer hover:underline" onClick={(e) => { e.stopPropagation(); if (!isBot && !isTrajectory) navigate(`/messages/${msg.sender_id}`) }}>{msg.sender_name}</button>
            {isTrajectory && <Badge className="text-[9px] px-1 py-0 h-4 bg-primary/20 text-primary border-0">admin</Badge>}
            {isBot && <Badge className="text-[9px] px-1 py-0 h-4 bg-violet-500/20 text-violet-600 border-0">Bot</Badge>}
          </span>
        )}

        <div className="relative">
        {(() => {
          const displayText = msg.text ? (msg._translated && msg._translatedText ? msg._translatedText : msg.text) : null
          const rawText = msg.text || null
          const vacancy = displayText && !isVoice && !isEditing ? decodeVacancyCard(rawText!) : null
          const poll = rawText && !isVoice && !isEditing ? decodePoll(rawText) : null
          const location = displayText && !isVoice && !isEditing ? decodeLocation(rawText!) : null
          const broadcast = rawText && !isVoice && !isEditing ? decodeBroadcast(rawText) : null

          if (vacancy) return (
            <div>
              <VacancyCard data={vacancy} isOwn={msg.is_mine} />
              <p className={cn("text-[10px] mt-0.5 px-1", msg.is_mine ? "text-right text-muted-foreground" : "text-muted-foreground")}>
                {formatTime(msg.created_at)}
              </p>
            </div>
          )

          if (poll) return (
            <div>
              <PollCard data={poll} messageId={msg.id} isOwn={msg.is_mine} />
              <p className={cn("text-[10px] mt-0.5 px-1", msg.is_mine ? "text-right text-muted-foreground" : "text-muted-foreground")}>
                {formatTime(msg.created_at)}
              </p>
            </div>
          )

          if (location) return (
            <div>
              <LocationCard data={location} isOwn={msg.is_mine} />
              <p className={cn("text-[10px] mt-0.5 px-1", msg.is_mine ? "text-right text-muted-foreground" : "text-muted-foreground")}>
                {formatTime(msg.created_at)}
              </p>
            </div>
          )

          if (broadcast) return (
            <div>
              <BroadcastCard data={broadcast} isOwn={msg.is_mine} />
              <p className={cn("text-[10px] mt-0.5 px-1", msg.is_mine ? "text-right text-muted-foreground" : "text-muted-foreground")}>
                {formatTime(msg.created_at)}
              </p>
            </div>
          )

          return (
            <div className={cn(
              "rounded-2xl px-3.5 py-2",
              msg.is_mine
                ? "bg-primary text-primary-foreground rounded-tr-sm"
                : "bg-muted rounded-tl-sm"
            )}>
              {msg.reply_preview && (
                <div className={cn(
                  "text-[11px] border-l-2 pl-2 mb-1.5 opacity-70 line-clamp-1",
                  msg.is_mine ? "border-primary-foreground/50" : "border-primary"
                )}>
                  {formatPreview(msg.reply_preview)}
                </div>
              )}

              {/* Voice message */}
              {isVoice && msg.file_url && (
                <>
                  <VoiceMessageBubble
                    audioUrl={msg.file_url}
                    duration={msg.duration || 0}
                    waveformData={msg.waveform_data || []}
                    isOwn={msg.is_mine}
                    transcription={showTranscription ? msg.transcription : null}
                    isTranscribing={msg._isTranscribing}
                    isTranslating={msg._isTranslating}
                    onTranscribe={() => {
                      if (msg.transcription) {
                        setShowTranscription(!showTranscription)
                      } else {
                        setShowTranscription(true)
                        onTranscribe(msg.id)
                      }
                    }}
                  />
                  {msg._translated && msg._translatedText && (
                    <div className="mt-1.5 pt-1.5 border-t border-dashed border-current/10">
                      <p className="text-[12px] leading-relaxed opacity-80">{msg._translatedText}</p>
                      <p className={cn("text-[10px] italic mt-0.5", msg.is_mine ? "text-primary-foreground/50" : "text-muted-foreground")}>
                        {language === 'ru' ? 'переведено' : 'translated'}
                      </p>
                    </div>
                  )}
                </>
              )}

              {/* Text message */}
              {!isVoice && displayText && !isEditing && (
                <>
                  {hasMarkdown(displayText)
                    ? <MarkdownMessage content={displayText} isOwn={msg.is_mine} />
                    : <MessageBody text={displayText} mentions={msg.mentions} onTagClick={onTagClick} currentUserId={currentUserId} isOwn={msg.is_mine} className="whitespace-pre-wrap" />
                  }
                  {msg._isTranslating && (
                    <div className="flex items-center gap-1.5 mt-1">
                      <div className={cn("size-3 rounded-full border-2 border-t-transparent animate-spin", msg.is_mine ? "border-primary-foreground/50" : "border-primary")} />
                      <span className={cn("text-[10px] italic", msg.is_mine ? "text-primary-foreground/50" : "text-muted-foreground")}>
                        {language === 'ru' ? 'Перевод...' : 'Translating...'}
                      </span>
                    </div>
                  )}
                  {msg._translated && !msg._isTranslating && (
                    <p className={cn("text-[10px] italic mt-0.5", msg.is_mine ? "text-primary-foreground/50" : "text-muted-foreground")}>
                      {language === 'ru' ? 'переведено' : 'translated'}
                    </p>
                  )}
                </>
              )}

              {/* Inline editor */}
              {isEditing && (
                <div className="flex flex-col gap-1.5">
                  <textarea aria-label="Поле ввода"
                    ref={editRef}
                    value={editText}
                    onChange={(e) => setEditText(e.target.value)}
                    onKeyDown={handleEditKeyDown}
                    className={cn(
                      "w-full resize-none rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-1",
                      msg.is_mine
                        ? "bg-primary-foreground/15 text-primary-foreground focus:ring-primary-foreground/30"
                        : "bg-background/80 text-foreground focus:ring-primary/30"
                    )}
                    rows={Math.min(editText.split('\n').length + 1, 6)}
                  />
                  <div className="flex items-center gap-1.5 justify-end">
                    <button type="button"
                      onClick={cancelEdit}
                      className={cn(
                        "px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors",
                        msg.is_mine ? "text-primary-foreground/60 hover:bg-primary-foreground/10" : "text-muted-foreground hover:bg-muted"
                      )}
                    >
                      {language === 'ru' ? 'Отмена' : 'Cancel'}
                    </button>
                    <button type="button"
                      onClick={confirmEdit}
                      className={cn(
                        "px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors",
                        msg.is_mine ? "bg-primary-foreground/20 text-primary-foreground hover:bg-primary-foreground/30" : "bg-primary/10 text-primary hover:bg-primary/20"
                      )}
                    >
                      {language === 'ru' ? 'Сохранить' : 'Save'}
                    </button>
                  </div>
                  <p className={cn("text-[10px]", msg.is_mine ? "text-primary-foreground/40" : "text-muted-foreground")}>
                    Esc: {language === 'ru' ? 'отмена' : 'cancel'}, Enter: {language === 'ru' ? 'сохранить' : 'save'}
                  </p>
                </div>
              )}

              {/* Image files */}
              {!isVoice && msg.file_url && msg.file_content_type && isImageFile(msg.file_content_type) && (
                <button type="button" className="block mt-1 cursor-pointer" onClick={() => onMediaOpen?.({ url: msg.file_url!, type: 'image', name: msg.file_name || undefined })}>
                  <div className="min-h-[200px] min-w-[200px] rounded-lg bg-muted/30 overflow-hidden">
                    <img src={msg.file_url} alt={msg.file_name || 'image'} className="rounded-lg max-w-full max-h-[300px] object-cover" />
                  </div>
                </button>
              )}

              {/* Video files */}
              {!isVoice && msg.file_url && msg.file_content_type && isVideoFile(msg.file_content_type) && (
                <button type="button" aria-label="Открыть видео" className="block mt-1 cursor-pointer relative group" onClick={() => onMediaOpen?.({ url: msg.file_url!, type: 'video', name: msg.file_name || undefined })}>
                  <div className="min-h-[200px] min-w-[200px] rounded-lg bg-muted/30 overflow-hidden">
                    <video aria-label="Видео" src={`${msg.file_url}#t=0.1`} className="rounded-lg max-w-full max-h-[300px] object-cover" muted preload="metadata" poster={msg.thumbnail_url || undefined}><track kind="captions" /></video>
                  </div>
                  <div className="absolute inset-0 flex items-center justify-center bg-gray-950/20 rounded-lg group-hover:bg-gray-950/30 transition-colors">
                    <div className="size-12 rounded-full bg-gray-950/60 flex items-center justify-center">
                      <div className="size-0 border-l-[18px] border-l-white border-y-[11px] border-y-transparent ml-1" />
                    </div>
                  </div>
                </button>
              )}

              {/* Other files */}
              {!isVoice && msg.file_url && msg.file_content_type && !isImageFile(msg.file_content_type) && !isVideoFile(msg.file_content_type) && (
                <a href={msg.file_url} target="_blank" rel="noopener noreferrer" className={cn("flex items-center gap-2 mt-1 p-2 rounded-lg transition-colors", msg.is_mine ? "bg-primary-foreground/10 hover:bg-primary-foreground/20" : "bg-background/50 hover:bg-background/80")}>
                  <FileText className="size-5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium truncate">{msg.file_name}</p>
                    <p className="text-[10px] opacity-60">{formatFileSize(msg.file_size)}</p>
                  </div>
                  <Download className="size-4 shrink-0 opacity-60" />
                </a>
              )}

              {msg._uploading && (
                <div className="flex items-center gap-2 mt-1">
                  <Loader2 className={cn("size-3.5 animate-spin", msg.is_mine ? "text-primary-foreground/70" : "text-muted-foreground")} />
                  <span className={cn("text-[11px]", msg.is_mine ? "text-primary-foreground/60" : "text-muted-foreground")}>
                    {language === 'ru' ? 'Загрузка...' : 'Uploading...'}
                  </span>
                </div>
              )}
              <p className={cn("text-[10px] mt-1 flex items-center gap-0.5", msg.is_mine ? "justify-end text-primary-foreground/60" : "text-muted-foreground")}>
                {formatTime(msg.created_at)}
                {msg.is_mine && !msg._uploading && <DoubleCheckIcon className="w-3.5 h-3" />}
              </p>
            </div>
          )
        })()}


        {/* Smiley button on hover → opens reaction picker */}
        {hovered && !isEditing && !showReactions && (
          <div className={cn("absolute z-20", msg.is_mine ? "-left-9" : "-right-9")} style={{ top: '50%', transform: 'translateY(-50%)' }}>
            <button type="button"
              onClick={() => setShowReactions(true)}
              className="size-7 rounded-full bg-card border shadow-md flex items-center justify-center hover:bg-accent transition-colors"
            >
              <SmilePlus className="size-4 text-muted-foreground" />
            </button>
          </div>
        )}
        {showReactions && <button type="button" aria-label="Закрыть" className="fixed inset-0 z-40 cursor-default" onClick={() => setShowReactions(false)} />}
        {showReactions && (
          <div className={cn(
            "absolute z-50 -top-10 flex items-center gap-0.5 bg-card border rounded-full shadow-lg px-1.5 py-1",
            msg.is_mine ? "right-0" : "left-0"
          )}>
            {QUICK_REACTIONS.map((emoji) => (
              <button type="button" key={emoji} onClick={() => { onReaction(msg.id, emoji, false); setShowReactions(false); setHovered(false) }} className="text-lg hover:scale-125 transition-transform px-0.5">{emoji}</button>
            ))}
            <div className="w-px h-5 bg-border mx-0.5" />
            <button type="button" onClick={e => openEmojiPicker(e.currentTarget)} className="size-7 flex items-center justify-center rounded-full hover:bg-muted"><Plus className="size-4 text-muted-foreground" /></button>
          </div>
        )}

        {/* Full emoji picker */}
        {showEmojiPicker && emojiAnchor && (
          <>
            <button type="button" aria-label="Закрыть" className="fixed inset-0 z-50 cursor-default" onClick={() => { setShowEmojiPicker(false); setHovered(false) }} />
            <dialog open className="fixed z-50" style={emojiPickerStyle(emojiAnchor)}>
              <Picker data={emojiData} i18n={language === 'ru' ? emojiI18nRu : undefined} onEmojiSelect={(e: any) => { onReaction(msg.id, e.native, false); setShowEmojiPicker(false); setShowReactions(false); setHovered(false) }} theme={theme} locale={language === 'ru' ? 'ru' : 'en'} previewPosition="none" skinTonePosition="none" maxFrequentRows={1} perLine={8} />
            </dialog>
          </>
        )}
        </div>

        {/* Reactions */}
        {msg.reactions.length > 0 && (
          <div className={cn("flex flex-wrap gap-1 mt-1", msg.is_mine && "justify-end")}>
            {msg.reactions.map((r) => (
              <button type="button" key={r.emoji} onClick={() => onReaction(msg.id, r.emoji, r.reacted)} className={cn("inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-xs border transition-colors", r.reacted ? "bg-primary/10 border-primary/30 text-primary" : "bg-muted border-transparent hover:border-border")}>
                <span>{r.emoji}</span><span className="text-[10px] font-medium">{r.count}</span>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  )
})

// ---------- Chat Area ----------

function ChatArea({
  channel,
  messages,
  loading,
  hasMore,
  canPost,
  onLoadMore,
  onSend,
  onFileUpload,
  onReaction,
  onDelete,
  onVoiceSend,
  onVideoNoteSend,
  onTranscribe,
  onTranslate,
  onEdit,
  onRetractVote,
  onBack,
}: {
  channel: ChannelInfo
  messages: ChannelMessageData[]
  loading: boolean
  hasMore: boolean
  canPost: boolean
  onLoadMore: () => void
  onSend: (text: string, replyToId?: number) => void
  onFileUpload: (file: File, text?: string, replyToId?: number) => void
  onReaction: (msgId: number, emoji: string, reacted: boolean) => void
  onDelete: (msgId: number) => void
  onVoiceSend: (blob: Blob, duration: number, waveform: number[], replyToId?: number) => void
  onVideoNoteSend: (blob: Blob, duration: number, thumbnail: string, replyToId?: number) => void
  onTranscribe: (msgId: number) => void
  onTranslate: (msgId: number) => void
  onEdit: (msgId: number, currentText: string) => void
  onRetractVote?: (msgId: number) => void
  onBack?: () => void
}) {
  const { language, theme, user: currentUser } = useAppStore()
  const [tagFilter, setTagFilter] = useState<string | null>(null)
  const [cp, setCp] = useState({
    text: '', replyTo: null as ChannelMessageData | null,
    showScrollDown: false, unreadInChat: 0, blocked: false, showInputEmoji: false,
    recordingMode: 'none' as 'none' | 'voice' | 'video',
    mediaMode: 'mic' as 'mic' | 'video',
    showVacancyPicker: false,
    showPlusMenu: false,
    showPollCreate: false,
    showLocationPicker: false,
    pendingVacancy: null as VacancyCardData | null,
    pendingFiles: [] as File[],
    mediaViewer: null as { url: string; type: 'image' | 'video'; name?: string } | null,
    showSearch: false, searchQuery: '', searchResults: [] as ChannelMessageData[],
    showMenu: false, showInfo: false, muted: false,
    liveStream: null as LiveStreamSession | null,
    showLivePanel: false,
    isChannelAdmin: false,
  })
  const { text, replyTo, showScrollDown, unreadInChat, blocked, showInputEmoji, recordingMode, mediaMode, showVacancyPicker, showPlusMenu, showPollCreate, showLocationPicker, pendingVacancy, pendingFiles } = cp
  const setText = (v: string) => setCp(s => ({ ...s, text: v }))
  const setPendingVacancy = (v: VacancyCardData | null) => setCp(s => ({ ...s, pendingVacancy: v }))
  const setPendingFiles = (v: File[] | ((p: File[]) => File[])) => setCp(s => ({ ...s, pendingFiles: typeof v === 'function' ? v(s.pendingFiles) : v }))
  const setReplyTo = (v: ChannelMessageData | null) => setCp(s => ({ ...s, replyTo: v }))
  const setShowScrollDown = (v: boolean) => setCp(s => ({ ...s, showScrollDown: v }))
  const setUnreadInChat = (v: number | ((p: number) => number)) => setCp(s => ({ ...s, unreadInChat: typeof v === 'function' ? v(s.unreadInChat) : v }))
  const setBlocked = (v: boolean) => setCp(s => ({ ...s, blocked: v }))
  const setShowInputEmoji = (v: boolean) => setCp(s => ({ ...s, showInputEmoji: v }))
  const setRecordingMode = (v: 'none' | 'voice' | 'video') => setCp(s => ({ ...s, recordingMode: v }))
  const setMediaMode = (v: 'mic' | 'video' | ((p: 'mic' | 'video') => 'mic' | 'video')) => setCp(s => ({ ...s, mediaMode: typeof v === 'function' ? v(s.mediaMode) : v }))
  const setShowVacancyPicker = (v: boolean) => setCp(s => ({ ...s, showVacancyPicker: v }))
  const setShowPlusMenu = (v: boolean) => setCp(s => ({ ...s, showPlusMenu: v }))
  const setShowPollCreate = (v: boolean) => setCp(s => ({ ...s, showPollCreate: v }))
  const pinnedRef = useRef<HTMLDivElement>(null)
  const mediaClickTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const photoInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const isAtBottomRef = useRef(true)
  const checkTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const appliedInitialScrollRef = useRef<string | null>(null)
  const [lastReadId, setLastReadId] = useState<number | null | undefined>(undefined)

  const scrollToBottom = useCallback(() => {
    virtuosoRef.current?.scrollToIndex({ index: 'LAST', behavior: 'smooth' })
  }, [])

  const handleReplyFromBubble = useCallback((m: ChannelMessageData) => {
    setReplyTo(m)
    textareaRef.current?.focus()
  }, [])

  const handleMediaOpen = useCallback((m: { url: string; type: 'image' | 'video'; name?: string }) => {
    setCp(s => ({ ...s, mediaViewer: m }))
  }, [])

  // Load mute status
  useEffect(() => {
    if (!channel.slug) return
    api.getChannelMute(channel.slug).then(r => setCp(s => ({ ...s, muted: r.muted }))).catch(() => {})
  }, [channel.slug])

  // Fetch last-read id for scroll-to-first-unread
  useEffect(() => {
    if (!channel.slug) return
    // react-doctor-disable-next-line react-doctor/no-adjust-state-on-prop-change
    setLastReadId(undefined)
    appliedInitialScrollRef.current = null
    // react-doctor-disable-next-line react-doctor/no-adjust-state-on-prop-change
    setUnreadInChat(0)
    api.getChannelReadState(channel.slug)
      .then(r => setLastReadId(r.last_read_message_id))
      .catch(() => setLastReadId(null))
  }, [channel.slug])


  useEffect(() => {
    const handler = () => setCp(s => ({ ...s, showLivePanel: true }))
    window.addEventListener(OPEN_BROADCAST_EVENT, handler)
    return () => window.removeEventListener(OPEN_BROADCAST_EVENT, handler)
  }, [])

  // Debounced moderation check while typing
  const autoResizeTextarea = () => {
    const el = textareaRef.current
    if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 160) + 'px'
  }

  const handleTextChange = (val: string) => {
    setText(val)
    setBlocked(false)
    setTimeout(autoResizeTextarea, 0)
    if (checkTimerRef.current) clearTimeout(checkTimerRef.current)
    if (!val.trim() || currentUser?.is_admin) return
    checkTimerRef.current = setTimeout(async () => {
      const ok = await api.checkChannelMessage(val.trim())
      if (!ok) setBlocked(true)
    }, 400)
  }

  const handleSend = () => {
    const hasContent = pendingVacancy || pendingFiles.length > 0 || (text.trim() && !blocked)
    if (!hasContent) return
    if (pendingVacancy) onSend(encodeVacancyCard(pendingVacancy), replyTo?.id)
    if (pendingFiles.length > 0) {
      const caption = !pendingVacancy ? text.trim() : undefined
      pendingFiles.forEach((f, i) => onFileUpload(f, i === 0 ? caption || undefined : undefined, replyTo?.id))
    } else if (text.trim() && !blocked) {
      onSend(text.trim(), replyTo?.id)
    }
    setCp(s => ({ ...s, text: '', pendingVacancy: null, pendingFiles: [], blocked: false, replyTo: null }))
    isAtBottomRef.current = true
    setTimeout(scrollToBottom, 50)
  }

  const handleSendLocation = (lat: number, lng: number, address?: string) => {
    onSend(encodeLocation({ lat, lng, address }), replyTo?.id)
    setReplyTo(null)
    setCp(s => ({ ...s, showLocationPicker: false }))
  }

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      handleSend()
    }
  }

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(e.target.files || [])
    const valid = files.filter(f => ALLOWED_MIME.has(f.type))
    const rejected = files.length - valid.length
    if (rejected > 0) toast.error(`${rejected} файл(ов) не поддерживается`)
    if (valid.length === 0) { e.target.value = ''; return }
    setPendingFiles(prev => {
      const combined = [...prev, ...valid]
      if (combined.length > 10) { toast.error('Максимум 10 файлов'); return combined.slice(0, 10) }
      return combined
    })
    e.target.value = ''
  }

  const searchTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const handleSearchChange = (val: string) => {
    setCp(s => ({ ...s, searchQuery: val }))
    if (searchTimerRef.current) clearTimeout(searchTimerRef.current)
    if (!val.trim()) { setCp(s => ({ ...s, searchResults: [] })); return }
    searchTimerRef.current = setTimeout(() => {
      api.searchChannelMessages(channel.slug, val.trim()).then(r => setCp(s => ({ ...s, searchResults: r }))).catch(() => {})
    }, 300)
  }

  const handleToggleMute = () => {
    const newMuted = !cp.muted
    setCp(s => ({ ...s, muted: newMuted, showMenu: false }))
    api.setChannelMute(channel.slug, newMuted).catch(() => setCp(s => ({ ...s, muted: !newMuted })))
  }

  const Icon = DIRECTION_ICONS[channel.slug] || Hash
  const filteredMessages = tagFilter
    ? messages.filter(m => m.text?.toLowerCase().includes(`#${tagFilter.toLowerCase()}`))
    : messages
  const dateGroups = groupMessagesByDate(filteredMessages, language)
  const groupCounts = useMemo(() => dateGroups.map(g => g.messages.length), [dateGroups])
  const flatMessages = useMemo(() => dateGroups.flatMap(g => g.messages), [dateGroups])

  const firstUnreadFlatIdx = useMemo(() => {
    if (!flatMessages.length || lastReadId === undefined || lastReadId === null) return -1
    return flatMessages.findIndex(m => m.id > lastReadId && !m.is_mine)
  }, [flatMessages, lastReadId])

  useEffect(() => {
    if (!channel.slug) return
    if (appliedInitialScrollRef.current === channel.slug) return
    if (!flatMessages.length || lastReadId === undefined) return
    appliedInitialScrollRef.current = channel.slug
    if (firstUnreadFlatIdx >= 0) {
      isAtBottomRef.current = false
      // react-doctor-disable-next-line react-doctor/no-derived-state
      setUnreadInChat(flatMessages.slice(firstUnreadFlatIdx).filter(m => !m.is_mine).length)
    } else {
      // react-doctor-disable-next-line react-doctor/no-adjust-state-on-prop-change react-doctor/no-chain-state-updates
      setUnreadInChat(0)
    }
  // react-doctor-disable-next-line react-doctor/exhaustive-deps
  }, [channel.slug, flatMessages.length, lastReadId, firstUnreadFlatIdx])

  const virtuosoRef = useRef<any>(null)

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="h-14 flex items-center gap-3 px-4 border-b shrink-0">
        {onBack && (
          <button type="button" onClick={onBack} className="md:hidden size-8 flex items-center justify-center rounded-full hover:bg-muted transition-colors shrink-0 -ml-1">
            <ChevronLeft className="size-5" />
          </button>
        )}
        <div className="size-9 rounded-lg bg-primary/10 flex items-center justify-center">
          <Icon className="size-5 text-primary" />
        </div>
        <div className="flex-1 min-w-0">
          <h3 className="font-semibold text-sm flex items-center gap-1.5">
            {channel.name}
            {channel.admin_only && <Lock className="size-3.5 text-muted-foreground" />}
          </h3>
          <p className="text-[11px] text-muted-foreground flex items-center gap-1">
            <Users className="size-3" />
            {channel.member_count} {language === 'ru' ? 'участников' : 'members'}
          </p>
        </div>

        {/* Search */}
        <button type="button"
          onClick={() => setCp(s => ({ ...s, showSearch: !s.showSearch, searchQuery: '', searchResults: [] }))}
          className="size-8 flex items-center justify-center rounded-full hover:bg-muted transition-colors"
        >
          <Search className="size-4.5 text-muted-foreground" />
        </button>

        {/* Three-dot menu */}
        <div className="relative">
          <button type="button"
            onClick={() => {
              setCp(s => ({ ...s, showMenu: !s.showMenu }))
              if (!cp.showMenu && channel) {
                api.isChannelAdmin(channel.slug).then(v => setCp(s => ({ ...s, isChannelAdmin: v }))).catch(() => {})
              }
            }}
            className="size-8 flex items-center justify-center rounded-full hover:bg-muted transition-colors"
          >
            <MoreVertical className="size-4.5 text-muted-foreground" />
          </button>
          {cp.showMenu && (
            <>
              <button type="button" aria-label="Закрыть меню" className="fixed inset-0 z-40 cursor-default" onClick={() => setCp(s => ({ ...s, showMenu: false }))} />
              <div className="absolute right-0 top-full mt-1 z-50 w-60 rounded-xl border bg-popover shadow-lg py-1.5 animate-in fade-in slide-in-from-top-2 duration-150">
                <button type="button"
                  onClick={() => setCp(s => ({ ...s, showInfo: true, showMenu: false }))}
                  className="w-full flex items-center gap-3 px-3.5 py-2.5 text-sm hover:bg-muted transition-colors"
                >
                  <Info className="size-4 text-blue-500" />
                  {language === 'ru' ? 'Информация' : 'Info'}
                </button>
                <button type="button"
                  onClick={handleToggleMute}
                  className="w-full flex items-center gap-3 px-3.5 py-2.5 text-sm hover:bg-muted transition-colors whitespace-nowrap"
                >
                  {cp.muted
                    ? <Bell className="size-4 text-green-500 shrink-0" />
                    : <BellOff className="size-4 text-orange-500 shrink-0" />
                  }
                  {cp.muted
                    ? (language === 'ru' ? 'Включить уведомления' : 'Unmute')
                    : (language === 'ru' ? 'Без уведомлений' : 'Mute')
                  }
                </button>
                {channel.slug !== 'announcements' && cp.isChannelAdmin && (
                  <button type="button"
                    onClick={async () => {
                      setCp(s => ({ ...s, showMenu: false }))
                      try {
                        const r = await api.getLiveStreamStatus(channel.slug)
                        setCp(s => ({
                          ...s,
                          liveStream: r.active && r.session ? r.session : null,
                          showLivePanel: true,
                        }))
                      } catch {
                        setCp(s => ({ ...s, showLivePanel: true }))
                      }
                    }}
                    className="w-full flex items-center gap-3 px-3.5 py-2.5 text-sm hover:bg-muted transition-colors"
                  >
                    <Radio className="size-4 text-red-500" />
                    {language === 'ru' ? 'Трансляция' : 'Live Stream'}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Live stream bar — Telegram style */}
      {cp.liveStream && !cp.showLivePanel && (
        <LiveStreamBar
          title={cp.liveStream.title}
          viewerCount={cp.liveStream.viewer_count}
          ru={language === 'ru'}
          onClick={() => setCp(s => ({ ...s, showLivePanel: true }))}
        />
      )}

      {/* Live stream modal */}
      {cp.showLivePanel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-gray-950/70 backdrop-blur-sm p-4 animate-in fade-in duration-150">
          <button
            type="button"
            className="absolute inset-0 cursor-default"
            aria-label="Close"
            onClick={() => setCp(s => ({ ...s, showLivePanel: false }))}
          />
          <div className="relative z-10 w-full max-w-2xl rounded-2xl border bg-background shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150">
            <LiveStreamPanel
              slug={channel.slug}
              channelName={channel.name}
              session={cp.liveStream}
              isAdmin={cp.isChannelAdmin}
              onClose={() => setCp(s => ({ ...s, showLivePanel: false }))}
              onStreamStarted={(session) => setCp(s => ({ ...s, liveStream: session }))}
              onStreamEnded={() => setCp(s => ({ ...s, liveStream: null, showLivePanel: false }))}
            />
          </div>
        </div>
      )}

      {/* Search panel */}
      {cp.showSearch && (
        <div className="border-b px-4 py-2 space-y-2">
          <div className="flex items-center gap-2">
            <Search className="size-4 text-muted-foreground shrink-0" />
            <input aria-label="Поиск сообщений..."
              ref={el => el?.focus()}
              value={cp.searchQuery}
              onChange={(e) => handleSearchChange(e.target.value)}
              placeholder={language === 'ru' ? 'Поиск сообщений...' : 'Search messages...'}
              className="flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground"
            />
            <button type="button" onClick={() => setCp(s => ({ ...s, showSearch: false, searchQuery: '', searchResults: [] }))} className="text-muted-foreground hover:text-foreground">
              <X className="size-4" />
            </button>
          </div>
          {cp.searchResults.length > 0 && (
            <div className="max-h-60 overflow-y-auto space-y-1">
              {cp.searchResults.map(msg => (
                <button type="button"
                  key={`sr-${msg.id}`}
                  onClick={() => {
                    setCp(s => ({ ...s, showSearch: false, searchQuery: '', searchResults: [] }))
                    const el = document.getElementById(`ch-msg-${msg.id}`)
                    if (el) { el.scrollIntoView({ behavior: 'smooth', block: 'center' }); el.classList.add('bg-primary/10'); setTimeout(() => el.classList.remove('bg-primary/10'), 2000) }
                  }}
                  className="w-full text-left px-3 py-2 rounded-lg hover:bg-muted transition-colors"
                >
                  <div className="flex items-baseline gap-2">
                    <span className="text-xs font-medium text-primary">{msg.sender_name}</span>
                    <span className="text-[10px] text-muted-foreground">{formatTime(msg.created_at)}</span>
                  </div>
                  <p className="text-xs text-muted-foreground truncate">{msg.text?.slice(0, 100)}</p>
                </button>
              ))}
            </div>
          )}
          {cp.searchQuery && cp.searchResults.length === 0 && (
            <p className="text-xs text-muted-foreground text-center py-2">
              {language === 'ru' ? 'Ничего не найдено' : 'No results'}
            </p>
          )}
        </div>
      )}

      {/* Channel info panel */}
      {cp.showInfo && (
        <div className="border-b bg-muted/30 px-4 py-3 space-y-2">
          <div className="flex items-center justify-between">
            <h4 className="text-sm font-semibold">{language === 'ru' ? 'Информация о канале' : 'Channel Info'}</h4>
            <button type="button" onClick={() => setCp(s => ({ ...s, showInfo: false }))} className="text-muted-foreground hover:text-foreground">
              <X className="size-4" />
            </button>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center gap-2">
              <div className="size-10 rounded-lg bg-primary/10 flex items-center justify-center">
                <Icon className="size-5 text-primary" />
              </div>
              <div>
                <p className="text-sm font-semibold">{channel.name}</p>
                <p className="text-[11px] text-muted-foreground flex items-center gap-1">
                  <Users className="size-3" /> {channel.member_count} {language === 'ru' ? 'участников' : 'members'}
                </p>
              </div>
            </div>
            {channel.description && (
              <p className="text-xs text-muted-foreground leading-relaxed">{channel.description}</p>
            )}
            {channel.admin_only && (
              <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Lock className="size-3" />
                {language === 'ru' ? 'Только для объявлений' : 'Announcements only'}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Pinned message bar — click scrolls to pinned message */}
      {channel.pinned_message && (
        <button type="button"
          onClick={() => pinnedRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })}
          className="w-full border-b bg-primary/5 px-4 py-2 flex items-center gap-2 hover:bg-primary/10 transition-colors text-left"
        >
          <div className="w-1 h-8 bg-primary rounded-full shrink-0" />
          <div className="flex-1 min-w-0 flex items-center gap-2">
            <span className="text-[11px] font-semibold text-primary">Траектория</span>
            <span className="text-[10px] bg-primary/15 text-primary px-2 py-0.5 rounded-full font-medium">
              {language === 'ru' ? 'Правила чата' : 'Chat rules'}
            </span>
          </div>
          <ChevronDown className="size-4 text-muted-foreground shrink-0" />
        </button>
      )}

      {/* Tag filter banner */}
      {tagFilter && (
        <div className="flex items-center gap-2 px-4 py-1.5 bg-primary/10 border-b text-sm">
          <Hash className="size-3.5 text-primary shrink-0" />
          <span className="text-primary font-medium">#{tagFilter}</span>
          <button type="button" onClick={() => setTagFilter(null)} className="ml-auto text-muted-foreground hover:text-foreground transition-colors">
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {/* Messages */}
      <div className="flex-1 overflow-hidden relative">
        {loading && messages.length === 0 && !channel.pinned_message && (
          <div className="flex items-center justify-center h-full">
            <div className="animate-spin rounded-full size-8 border-b-2 border-primary" />
          </div>
        )}

        {!loading && messages.length === 0 && !channel.pinned_message && (
          <div className="flex flex-col items-center justify-center h-full text-center px-4">
            <div className="size-16 rounded-2xl bg-primary/10 flex items-center justify-center mb-4">
              <Icon className="size-8 text-primary" />
            </div>
            <h3 className="font-semibold text-lg mb-1">{channel.name}</h3>
            <p className="text-sm text-muted-foreground max-w-sm">
              {language === 'ru'
                ? 'Начните обсуждение! Здесь вы можете общаться с коллегами по направлению.'
                : 'Start the discussion! Chat with peers in your field here.'}
            </p>
          </div>
        )}

        {flatMessages.length > 0 && lastReadId !== undefined && (
          <GroupedVirtuoso
            key={channel.slug}
            ref={virtuosoRef}
            groupCounts={groupCounts}
            computeItemKey={(index) => flatMessages[index]?.id ?? index}
            groupContent={(index) => (
              <div className="flex justify-center my-3 sticky top-0 z-10">
                <span className="text-[11px] text-muted-foreground bg-muted px-3 py-1 rounded-full">
                  {dateGroups[index]?.date}
                </span>
              </div>
            )}
            itemContent={(index) => {
              const msg = flatMessages[index]
              if (!msg) return null
              return (
                <MessageBubble
                  key={msg.id}
                  msg={msg}
                  canPost={canPost}
                  onReaction={onReaction}
                  onReply={handleReplyFromBubble}
                  onDelete={onDelete}
                  onTranscribe={onTranscribe}
                  onTranslate={onTranslate}
                  onEdit={onEdit}
                  onRetractVote={onRetractVote}
                  onTagClick={setTagFilter}
                  onMediaOpen={handleMediaOpen}
                />
              )
            }}
            components={{
              Header: () => (
                <>
                  {channel.pinned_message && (
                    <div ref={pinnedRef} className="px-4 py-3">
                      <div className="flex items-start gap-3 max-w-[85%]">
                        <div className="size-9 rounded-full bg-gray-950 flex items-center justify-center shrink-0">
                          <img src="/favicon.svg" alt="Траектория" className="size-7" />
                        </div>
                        <div>
                          <div className="flex items-baseline gap-2 mb-1">
                            <span className="text-sm font-semibold text-primary">Траектория</span>
                            <span className="text-[10px] text-muted-foreground">{language === 'ru' ? 'закреплено' : 'pinned'}</span>
                          </div>
                          <div className="rounded-2xl rounded-tl-sm bg-muted px-3.5 py-2">
                            <div className="text-sm whitespace-pre-line leading-relaxed">
                              {channel.pinned_message.split(/\*\*(.*?)\*\*/).map((part, pi) =>
                                pi % 2 === 1 ? <strong key={`p-${pi}-${part.slice(0,8)}`}>{part}</strong> : <span key={`p-${pi}-${part.slice(0,8)}`}>{part}</span>
                              )}
                            </div>
                          </div>
                        </div>
                      </div>
                    </div>
                  )}
                  {hasMore && (
                    <div className="flex justify-center py-3">
                      <Button variant="ghost" size="sm" onClick={onLoadMore} disabled={loading}>
                        {loading ? '...' : (language === 'ru' ? 'Загрузить ранее' : 'Load earlier')}
                      </Button>
                    </div>
                  )}
                </>
              ),
            }}
            followOutput="smooth"
            initialTopMostItemIndex={firstUnreadFlatIdx >= 0 ? firstUnreadFlatIdx : flatMessages.length - 1}
            atBottomStateChange={(atBottom) => {
              isAtBottomRef.current = atBottom
              setShowScrollDown(!atBottom)
              if (atBottom && appliedInitialScrollRef.current === channel.slug) {
                setUnreadInChat(0)
                api.markChannelRead(channel.slug).catch(() => {})
              }
            }}
            startReached={() => { if (hasMore && !loading) onLoadMore() }}
            className="h-full"
          />
        )}
      </div>

      {/* Scroll to bottom button with unread counter */}
      {showScrollDown && (
        <div className="absolute bottom-24 right-6 z-10">
          <Button
            size="icon"
            variant="secondary"
            className="rounded-full shadow-lg relative"
            onClick={() => {
              virtuosoRef.current?.scrollToIndex({ index: flatMessages.length - 1, behavior: 'smooth' })
              setUnreadInChat(0)
            }}
          >
            <ChevronDown className="size-5" />
            {unreadInChat > 0 && (
              <span className="absolute -top-1.5 -right-1.5 min-w-[20px] h-5 px-1 bg-primary text-primary-foreground text-[10px] font-bold rounded-full flex items-center justify-center ring-2 ring-background">
                {unreadInChat > 99 ? '99+' : unreadInChat}
              </span>
            )}
          </Button>
        </div>
      )}

      {/* Pending files preview */}
      {pendingFiles.length > 0 && (
        <div className="flex gap-2 px-4 py-2 border-t flex-wrap">
          {pendingFiles.map((file, i) => (
            <div key={`${file.name}-${file.size}`} className="relative group shrink-0">
              {isImageMime(file.type) ? (
                <img src={URL.createObjectURL(file)} alt={file.name}
                  className="size-16 rounded-lg object-cover border border-border" />
              ) : (
                <div className="size-16 rounded-lg bg-muted border border-border flex flex-col items-center justify-center gap-1 px-1">
                  <FileText className="size-5 text-muted-foreground shrink-0" />
                  <span className="text-[9px] text-muted-foreground text-center break-all leading-tight line-clamp-2">{file.name}</span>
                </div>
              )}
              <button type="button"
                onClick={() => setPendingFiles(prev => prev.filter((_, j) => j !== i))}
                className="absolute -top-1.5 -right-1.5 size-4 rounded-full bg-destructive flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
              >
                <X className="size-2.5 text-white" />
              </button>
            </div>
          ))}
          {pendingFiles.length < 10 && (
            <button type="button" onClick={() => fileInputRef.current?.click()}
              className="size-16 rounded-lg border-2 border-dashed border-border flex items-center justify-center text-muted-foreground hover:border-primary hover:text-primary transition-colors shrink-0">
              <Plus className="size-5" />
            </button>
          )}
        </div>
      )}

      {/* Vacancy preview */}
      {pendingVacancy && (
        <div className="flex items-center gap-2 px-4 py-2 border-t bg-muted/30">
          <Briefcase className="size-4 text-primary shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-primary truncate">{pendingVacancy.title}</p>
            <p className="text-xs text-muted-foreground truncate">{pendingVacancy.company}</p>
          </div>
          <button type="button" onClick={() => setPendingVacancy(null)} className="p-1 hover:bg-muted rounded shrink-0">
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {/* Reply preview */}
      {replyTo && (
        <div className="flex items-center gap-2 px-4 py-2 border-t bg-muted/30">
          <Reply className="size-4 text-primary shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-primary">{replyTo.sender_name}</p>
            <p className="text-xs text-muted-foreground truncate">{formatPreview(replyTo.text) || '[файл]'}</p>
          </div>
          <button type="button" onClick={() => setReplyTo(null)} className="p-1 hover:bg-muted rounded">
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {/* Input area */}
      {canPost ? (
        <div className="px-4 py-2 border-t relative">
          {/* Video note recorder overlay */}
          {recordingMode === 'video' && (
            <VideoNoteRecorder
              onSend={(blob, dur, thumb) => {
                onVideoNoteSend(blob, dur, thumb, replyTo?.id)
                setRecordingMode('none')
                setReplyTo(null)
              }}
              onCancel={() => setRecordingMode('none')}
            />
          )}

          {/* Voice recorder inline */}
          {recordingMode === 'voice' && (
            <VoiceRecorder
              onSend={(blob, dur, waveform) => {
                onVoiceSend(blob, dur, waveform, replyTo?.id)
                setRecordingMode('none')
                setReplyTo(null)
              }}
              onCancel={() => setRecordingMode('none')}
            />
          )}

          {/* Normal input */}
          {recordingMode === 'none' && (
            <>
              {showInputEmoji && (
                <div className="absolute bottom-full right-0 z-50 mb-2">
                  <Picker
                    data={emojiData}
                    i18n={language === 'ru' ? emojiI18nRu : undefined}
                    onEmojiSelect={(emoji: any) => {
                      const el = textareaRef.current
                      if (el) {
                        const start = el.selectionStart ?? text.length
                        const end = el.selectionEnd ?? text.length
                        const newText = text.slice(0, start) + emoji.native + text.slice(end)
                        handleTextChange(newText)
                        setTimeout(() => {
                          const pos = start + emoji.native.length
                          el.setSelectionRange(pos, pos)
                          el.focus()
                        }, 0)
                      } else {
                        handleTextChange(text + emoji.native)
                      }
                      setShowInputEmoji(false)
                    }}
                    theme={theme}
                    locale={language === 'ru' ? 'ru' : 'en'}
                    previewPosition="none"
                    skinTonePosition="none"
                    maxFrequentRows={1}
                    perLine={8}
                  />
                </div>
              )}
              {showVacancyPicker && (
                <VacancyPickerModal
                  onSelect={t => { const v = decodeVacancyCard(t); if (v) setPendingVacancy(v); setShowVacancyPicker(false) }}
                  onClose={() => setShowVacancyPicker(false)}
                />
              )}
              {showPollCreate && (
                <PollCreateModal
                  ru={language === 'ru'}
                  onSubmit={(poll) => {
                    onSend(encodePoll(poll), replyTo?.id)
                    setReplyTo(null)
                    setShowPollCreate(false)
                  }}
                  onClose={() => setShowPollCreate(false)}
                />
              )}
              {showLocationPicker && (
                <LocationPickerModal
                  ru={language === 'ru'}
                  onSend={handleSendLocation}
                  onClose={() => setCp(s => ({ ...s, showLocationPicker: false }))}
                />
              )}
              <div className="flex items-center gap-2">
                <input aria-label="Выбор файла" ref={fileInputRef} type="file" className="hidden" multiple accept={ALLOWED_ACCEPT} onChange={handleFileChange} />
                <input aria-label="Выбор файла" ref={photoInputRef} type="file" className="hidden" multiple accept="image/*,video/*" onChange={handleFileChange} />
                <div className="relative">
                  <Button variant="ghost" size="icon" className="shrink-0 size-[38px] [&_svg]:!size-5"
                    onClick={() => setShowPlusMenu(!showPlusMenu)}>
                    <Plus className={cn("size-5 text-muted-foreground transition-transform", showPlusMenu && "rotate-45")} />
                  </Button>
                  {showPlusMenu && (
                    <div className="absolute bottom-full left-0 mb-2 w-52 bg-popover border rounded-xl shadow-lg z-50 overflow-hidden">
                      <button type="button" className="flex items-center gap-3 w-full px-4 py-2.5 text-sm hover:bg-muted transition-colors"
                        onClick={() => { setShowPlusMenu(false); photoInputRef.current?.click() }}>
                        <Camera className="size-4 text-blue-500" />
                        {language === 'ru' ? 'Фото и видео' : 'Photo & Video'}
                      </button>
                      <button type="button" className="flex items-center gap-3 w-full px-4 py-2.5 text-sm hover:bg-muted transition-colors"
                        onClick={() => { setShowPlusMenu(false); fileInputRef.current?.click() }}>
                        <File className="size-4 text-green-500" />
                        {language === 'ru' ? 'Файл' : 'File'}
                      </button>
                      <button type="button" className="flex items-center gap-3 w-full px-4 py-2.5 text-sm hover:bg-muted transition-colors"
                        onClick={() => { setShowPlusMenu(false); setShowPollCreate(true) }}>
                        <BarChart3 className="size-4 text-violet-500" />
                        {language === 'ru' ? 'Опрос' : 'Poll'}
                      </button>
                      <button type="button" className="flex items-center gap-3 w-full px-4 py-2.5 text-sm hover:bg-muted transition-colors"
                        onClick={() => { setShowPlusMenu(false); setShowVacancyPicker(true) }}>
                        <Briefcase className="size-4 text-orange-500" />
                        {language === 'ru' ? 'Вакансия' : 'Vacancy'}
                      </button>
                      <button type="button" className="flex items-center gap-3 w-full px-4 py-2.5 text-sm hover:bg-muted transition-colors"
                        onClick={() => { setShowPlusMenu(false); setCp(s => ({ ...s, showLocationPicker: true })) }}>
                        <MapPin className="size-4 text-red-500" />
                        {language === 'ru' ? 'Местоположение' : 'Location'}
                      </button>
                    </div>
                  )}
                </div>
                <div className="flex-1 relative">
                  {(text.startsWith('@video ') || text === '@video') && (
                    <div className="absolute bottom-full left-0 mb-1 px-3 py-1.5 bg-popover border rounded-lg text-xs text-muted-foreground shadow-md z-10 whitespace-nowrap">
                      <Bot className="size-3 inline mr-1 text-violet-500" />
                      @video &lt;YouTube или прямая ссылка на видео&gt;
                    </div>
                  )}
                  {(text.startsWith('@rag ') || text === '@rag') && (
                    <div className="absolute bottom-full left-0 mb-1 px-3 py-1.5 bg-popover border rounded-lg text-xs text-muted-foreground shadow-md z-10 whitespace-nowrap">
                      <Bot className="size-3 inline mr-1 text-violet-500" />
                      @rag &lt;{language === 'ru' ? 'ваш вопрос о содержимом канала' : 'your question about channel content'}&gt;
                    </div>
                  )}
                  {(text.startsWith('@arxiv ') || text === '@arxiv') && (
                    <div className="absolute bottom-full left-0 mb-1 px-3 py-1.5 bg-popover border rounded-lg text-xs text-muted-foreground shadow-md z-10 whitespace-nowrap">
                      <Bot className="size-3 inline mr-1 text-violet-500" />
                      @arxiv &lt;{language === 'ru' ? 'название или тема статьи' : 'paper title or topic'}&gt;
                    </div>
                  )}
                  {(text.startsWith('@github ') || text === '@github') && (
                    <div className="absolute bottom-full left-0 mb-1 px-3 py-1.5 bg-popover border rounded-lg text-xs text-muted-foreground shadow-md z-10 whitespace-nowrap">
                      <Bot className="size-3 inline mr-1 text-violet-500" />
                      @github &lt;owner/repo&gt;
                    </div>
                  )}
                  {(text.startsWith('@code ') || text === '@code') && (
                    <div className="absolute bottom-full left-0 mb-1 px-3 py-1.5 bg-popover border rounded-lg text-xs text-muted-foreground shadow-md z-10 whitespace-nowrap">
                      <Bot className="size-3 inline mr-1 text-violet-500" />
                      @code &lt;{language === 'ru' ? 'код или вопрос по программированию' : 'code or programming question'}&gt;
                    </div>
                  )}
                  {(text.startsWith('@book ') || text === '@book') && (
                    <div className="absolute bottom-full left-0 mb-1 px-3 py-1.5 bg-popover border rounded-lg text-xs text-muted-foreground shadow-md z-10 whitespace-nowrap">
                      <Bot className="size-3 inline mr-1 text-violet-500" />
                      @book &lt;{language === 'ru' ? 'название книги' : 'book title'}&gt;
                    </div>
                  )}
                  <MentionInput
                    ref={textareaRef}
                    value={text}
                    onChange={handleTextChange}
                    onKeyDown={handleKeyDown}
                    slug={channel.slug}
                    placeholder={language === 'ru' ? 'Сообщение...' : 'Message...'}
                    rows={1}
                    className="w-full resize-none bg-muted rounded-xl pl-4 pr-10 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 overflow-y-auto"
                  />
                  <button
                    type="button"
                    onClick={() => setShowInputEmoji(!showInputEmoji)}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
                  >
                    <Smile className="size-5" />
                  </button>
                </div>
                {(text.trim() || pendingVacancy || pendingFiles.length > 0) ? (
                  <Button size="icon" className="shrink-0 size-[38px] rounded-xl -translate-y-1" onClick={handleSend}>
                    <Send className="size-4" />
                  </Button>
                ) : (
                  <Button
                    variant="ghost"
                    size="icon"
                    className="shrink-0 size-[38px] [&_svg]:!size-6 -translate-y-1"
                    onClick={() => {
                      if (mediaClickTimer.current) {
                        // Second click within 300ms = double click → toggle mode
                        clearTimeout(mediaClickTimer.current)
                        mediaClickTimer.current = null
                        setMediaMode((m) => m === 'mic' ? 'video' : 'mic')
                      } else {
                        // First click → wait 300ms, then start recording
                        mediaClickTimer.current = setTimeout(() => {
                          mediaClickTimer.current = null
                          setRecordingMode(mediaMode === 'mic' ? 'voice' : 'video')
                        }, 300)
                      }
                    }}
                    title={mediaMode === 'mic'
                      ? (language === 'ru' ? 'Голосовое (2x клик — видео)' : 'Voice (dbl-click — video)')
                      : (language === 'ru' ? 'Видео (2x клик — голосовое)' : 'Video (dbl-click — voice)')
                    }
                  >
                    {mediaMode === 'mic'
                      ? <Mic className="text-muted-foreground" />
                      : <Video className="text-muted-foreground" />
                    }
                  </Button>
                )}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="px-4 py-3 border-t">
          <div className="flex items-center justify-center gap-2 text-muted-foreground text-sm py-1">
            <Megaphone className="size-4" />
            {language === 'ru'
              ? 'Только для объявлений'
              : 'Announcements only'}
          </div>
        </div>
      )}

      {cp.mediaViewer && (
        <MediaViewer
          items={[cp.mediaViewer]}
          onClose={() => setCp(s => ({ ...s, mediaViewer: null }))}
        />
      )}

      {/* BroadcastModal removed — replaced by inline LiveStreamPanel above */}
    </div>
  )
}

// ---------- Main Channels Page ----------

export default function Channels() {
  const { slug: paramSlug } = useParams<{ slug?: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const { user, language } = useAppStore()
  const { resetChannel, resetChannelMention } = useWsNotifStore()

  const cache = useChatCache()
  const [localSt, setLocalSt] = useState({
    activeSlug: (paramSlug || null) as string | null,
    loading: false, channelsLoading: !cache.channelsLoaded,
  })
  // react-doctor-disable-next-line react-doctor/no-event-handler
  const { activeSlug, loading, channelsLoading } = localSt
  const channels = cache.channels
  const messages = activeSlug ? (cache.channelMessages[activeSlug] || []) : []
  const hasMore = activeSlug ? (cache.channelHasMore[activeSlug] ?? true) : true
  const setChannels = (v: ChannelInfo[] | ((p: ChannelInfo[]) => ChannelInfo[])) => {
    const next = typeof v === 'function' ? v(cache.channels) : v
    cache.setChannels(next)
  }
  const setActiveSlug = (v: string | null) => setLocalSt(s => ({ ...s, activeSlug: v }))
  const setMessages = (v: ChannelMessageData[] | ((p: ChannelMessageData[]) => ChannelMessageData[])) => {
    if (!activeSlug) return
    if (typeof v === 'function') {
      cache.updateChannelMessage(activeSlug, v)
    } else {
      cache.setChannelMessages(activeSlug, v)
    }
  }
  const setLoading = (v: boolean) => setLocalSt(s => ({ ...s, loading: v }))
  const setHasMore = (v: boolean) => { if (activeSlug) cache.setChannelHasMore(activeSlug, v) }
  const setChannelsLoading = (v: boolean) => setLocalSt(s => ({ ...s, channelsLoading: v }))

  const highlightParam = searchParams.get('highlight')
  const highlightRef = useRef<number | null>(null)

  // Sync URL slug → activeSlug
  useEffect(() => {
    if (paramSlug && paramSlug !== activeSlug) {
      setActiveSlug(paramSlug)
    }
  // react-doctor-disable-next-line react-doctor/exhaustive-deps
  }, [paramSlug])

  // Load channels (skip if cached)
  // react-doctor-disable-next-line react-doctor/no-cascading-set-state
  useEffect(() => {
    if (!isProUser(user)) return
    if (cache.channelsLoaded) {
      if (!activeSlug && cache.channels.length > 0) {
        const userDir = user?.onboarding?.desired_direction
        const match = cache.channels.find((c: ChannelInfo) => c.slug === userDir)
        const slug = match?.slug || cache.channels[0].slug
        setLocalSt(s => ({ ...s, activeSlug: slug, channelsLoading: false }))
        navigate(`/channels/${slug}`, { replace: true })
      }
      return
    }
    api.getChannels().then((chs) => {
      cache.setChannels(chs)
      if (!activeSlug && chs.length > 0) {
        const userDir = user?.onboarding?.desired_direction
        const match = chs.find((c: ChannelInfo) => c.slug === userDir)
        const slug = match?.slug || chs[0].slug
        setLocalSt(s => ({ ...s, activeSlug: slug, channelsLoading: false }))
        navigate(`/channels/${slug}`, { replace: true })
      } else {
        setChannelsLoading(false)
      }
    }).catch(() => setChannelsLoading(false))
  // react-doctor-disable-next-line react-doctor/exhaustive-deps
  }, [user])

  // Load messages when channel or highlight changes (skip if cached)
  // react-doctor-disable-next-line react-doctor/no-cascading-set-state
  useEffect(() => {
    if (!activeSlug) return
    const aroundId = highlightParam ? parseInt(highlightParam) : undefined
    if (aroundId) highlightRef.current = aroundId

    setActiveChannel(activeSlug)
    resetChannel(activeSlug)
    resetChannelMention(activeSlug)

    // Use cached messages if available and no highlight jump
    const cached = cache.channelMessages[activeSlug]
    if (cached && cached.length > 0 && !aroundId) {
      setLoading(false)
      return () => setActiveChannel(null)
    }

    setLoading(true)
    api.getChannelMessages(activeSlug, undefined, 50, aroundId).then((msgs) => {
      cache.setChannelMessages(activeSlug, msgs)
      cache.setChannelHasMore(activeSlug, msgs.length >= 50)
      setLoading(false)
    }).catch(() => setLoading(false))

    // Check for active live stream and channel admin status
    api.getLiveStreamStatus(activeSlug).then(r => {
      if (r.active && r.session) setCp(s => ({ ...s, liveStream: r.session }))
      else setCp(s => ({ ...s, liveStream: null, showLivePanel: false }))
    }).catch(() => {})
    api.isChannelAdmin(activeSlug).then(v => {
      setCp(s => ({ ...s, isChannelAdmin: v }))
    }).catch(() => {})

    return () => setActiveChannel(null)
  // react-doctor-disable-next-line react-doctor/exhaustive-deps
  }, [activeSlug, highlightParam])

  // Scroll to highlighted message after messages render
  useEffect(() => {
    const targetId = highlightRef.current
    if (!targetId || messages.length === 0) return
    // Check if target message is in loaded messages
    if (!messages.some(m => m.id === targetId)) return
    const timer = setTimeout(() => {
      const el = document.getElementById(`ch-msg-${targetId}`)
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        el.style.transition = 'background-color 0.3s'
        el.style.backgroundColor = 'rgba(59,130,246,0.25)'
        setTimeout(() => { el.style.backgroundColor = '' }, 2500)
      }
      highlightRef.current = null
      const sp = new URLSearchParams(window.location.search)
      sp.delete('highlight')
      sp.delete('_t')
      const clean = sp.toString()
      window.history.replaceState(null, '', window.location.pathname + (clean ? `?${clean}` : ''))
    }, 400)
    return () => clearTimeout(timer)
  // react-doctor-disable-next-line react-doctor/exhaustive-deps
  }, [messages])

  // WebSocket handler
  useWs(useCallback((data: WsMessage) => {
    if (data.type === 'new_channel_message' && data.channel_slug) {
      const msg = (data as any).message
      if (!msg) return

      // Update channels list last message
      setChannels((prev) =>
        prev.map((ch) =>
          ch.slug === data.channel_slug
            ? { ...ch, last_message: msg.text ? formatPreview(msg.text) : '[файл]', last_message_at: msg.created_at }
            : ch
        )
      )

      // Add message to cache (active or background channel)
      const slug = data.channel_slug!
      if (slug === activeSlug) {
        setMessages((prev) => {
          if (prev.some((m) => m.id === msg.id)) return prev
          return [...prev, msg]
        })
        if (msg.is_mine || isAtBottomRef.current) {
          scheduleMarkChannelRead(slug)
        }
        if (!msg.is_mine && !isAtBottomRef.current) {
          setUnreadInChat(n => n + 1)
        }
      } else {
        cache.appendChannelMessages(slug, [msg])
      }
    }

    if (data.type === 'channel_reaction' && data.message_id && data.reactions) {
      const serverReactions = data.reactions as { emoji: string; count: number }[]
      setMessages((prev) =>
        prev.map((m) => {
          if (m.id !== data.message_id) return m
          const reactions = serverReactions.map((r) => {
            const local = m.reactions.find((lr) => lr.emoji === r.emoji)
            return { ...r, reacted: local?.reacted ?? false }
          })
          return { ...m, reactions }
        })
      )
    }

    if (data.type === 'channel_message_edited' && data.message_id && data.text) {
      setMessages((prev) =>
        prev.map((m) => m.id === data.message_id ? { ...m, text: data.text as string } : m)
      )
    }

    if (data.type === 'channel_message_deleted' && data.message_id) {
      setMessages((prev) => prev.filter((m) => m.id !== data.message_id))
      deleteChannelMessage(data.message_id as number)
    }

    if (data.type === 'broadcast_live_started' && data.channel_slug === activeSlug) {
      const session = (data as any).session
      if (session) setCp(s => ({ ...s, liveStream: session }))
    }
    if (data.type === 'broadcast_live_ended' && data.channel_slug === activeSlug) {
      setCp(s => ({ ...s, liveStream: null, showLivePanel: false }))
    }
  // react-doctor-disable-next-line react-doctor/exhaustive-deps
  }, [activeSlug]))

  const handleSelectChannel = (slug: string) => {
    setActiveSlug(slug)
    navigate(`/channels/${slug}`, { replace: true })
  }

  const handleLoadMore = async () => {
    if (!activeSlug || loading || !hasMore || messages.length === 0) return
    setLoading(true)
    const oldest = messages[0]
    try {
      const older = await api.getChannelMessages(activeSlug, oldest.id)
      if (older.length < 50) setHasMore(false)
      setMessages((prev) => [...older, ...prev])
    } catch { /* ignore */ }
    setLoading(false)
  }

  const optimisticIdRef = useRef(-1)

  const handleSend = async (text: string, replyToId?: number) => {
    if (!activeSlug || !user) return
    const tempId = optimisticIdRef.current--
    const optimistic: ChannelMessageData = {
      id: tempId,
      channel_id: 0,
      sender_id: user.id,
      sender_name: user.name || 'Вы',
      sender_avatar: user.avatar_url || null,
      text,
      message_type: 'text',
      file_url: null,
      file_name: null,
      file_size: null,
      file_content_type: null,
      duration: null,
      waveform_data: null,
      thumbnail_url: null,
      reply_to_id: replyToId || null,
      reply_preview: null,
      reactions: [],
      is_mine: true,
      created_at: new Date().toISOString(),
      transcription: null,
    }
    setMessages((prev) => [...prev, optimistic])
    try {
      const msg = await api.sendChannelMessage(activeSlug, text, replyToId)
      // Replace optimistic message with real one
      setMessages((prev: ChannelMessageData[]) => {
        const updated = prev.map((m: ChannelMessageData) => m.id === tempId ? msg : m)
        // Deduplicate if WS already delivered it
        const seen = new Set<number>()
        return updated.filter((m: ChannelMessageData) => {
          if (seen.has(m.id)) return false
          seen.add(m.id)
          return true
        })
      })
    } catch (err: any) {
      // Remove optimistic message on error
      setMessages((prev) => prev.filter((m) => m.id !== tempId))
      toast.error(err?.message || (language === 'ru' ? 'Не удалось отправить' : 'Failed to send'))
    }
  }

  const handleFileUpload = async (file: File, text?: string, replyToId?: number) => {
    if (!activeSlug || !user) return
    const tempId = optimisticIdRef.current--
    const isImg = file.type.startsWith('image/')
    const isVid = file.type.startsWith('video/')
    const optimistic: ChannelMessageData = {
      id: tempId, channel_id: 0, sender_id: user.id,
      sender_name: user.name || 'Вы', sender_avatar: user.avatar_url || null,
      text: text || null, message_type: 'text',
      file_url: isImg ? URL.createObjectURL(file) : null,
      file_name: file.name, file_size: file.size,
      file_content_type: file.type, duration: null,
      waveform_data: null, thumbnail_url: null,
      reply_to_id: replyToId || null, reply_preview: null,
      reactions: [], is_mine: true,
      created_at: new Date().toISOString(), transcription: null,
      _uploading: true,
    }
    setMessages((prev) => [...prev, optimistic])
    try {
      const msg = await api.uploadChannelFile(activeSlug, file, text, replyToId)
      setMessages((prev) => {
        const updated = prev.map((m) => m.id === tempId ? msg : m)
        const seen = new Set<number>()
        return updated.filter((m) => { if (seen.has(m.id)) return false; seen.add(m.id); return true })
      })
    } catch (err: any) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId))
      toast.error(err?.message || (language === 'ru' ? 'Не удалось загрузить файл' : 'File upload failed'))
    }
  }

  const handleReaction = async (msgId: number, emoji: string, reacted: boolean) => {
    // Optimistic update BEFORE API call to avoid double-count from WS event arriving after await
    setMessages((prev) =>
      prev.map((m) => {
        if (m.id !== msgId) return m
        let reactions = [...m.reactions]
        if (reacted) {
          reactions = reactions.flatMap((r) => {
            const next = r.emoji === emoji ? { ...r, count: r.count - 1, reacted: false } : r
            return next.count > 0 ? [next] : []
          })
        } else {
          const existing = reactions.find((r) => r.emoji === emoji)
          if (existing) {
            reactions = reactions.map((r) =>
              r.emoji === emoji ? { ...r, count: r.count + 1, reacted: true } : r
            )
          } else {
            reactions.push({ emoji, count: 1, reacted: true })
          }
        }
        return { ...m, reactions }
      })
    )
    try {
      if (reacted) {
        await api.removeChannelReaction(msgId, emoji)
      } else {
        await api.addChannelReaction(msgId, emoji)
      }
    } catch { /* ignore */ }
  }

  const handleDelete = async (msgId: number) => {
    try {
      await api.deleteChannelMessage(msgId)
      setMessages((prev) => prev.filter((m) => m.id !== msgId))
    } catch {
      toast.error(language === 'ru' ? 'Не удалось удалить' : 'Failed to delete')
    }
  }

  const handleRetractVote = async (msgId: number) => {
    try {
      await api.retractPollVote(msgId)
      window.dispatchEvent(new CustomEvent('poll-retracted', { detail: { messageId: msgId } }))
      toast.success(language === 'ru' ? 'Голос отозван' : 'Vote retracted')
    } catch {
      toast.error(language === 'ru' ? 'Не удалось отозвать голос' : 'Failed to retract vote')
    }
  }

  const handleVoiceSend = async (blob: Blob, duration: number, waveform: number[], replyToId?: number) => {
    if (!activeSlug || !user) return
    const tempId = optimisticIdRef.current--
    const optimistic: ChannelMessageData = {
      id: tempId, channel_id: 0, sender_id: user.id,
      sender_name: user.name || 'Вы', sender_avatar: user.avatar_url || null,
      text: null, message_type: 'voice',
      file_url: null, file_name: null, file_size: blob.size,
      file_content_type: 'audio/webm', duration, waveform_data: waveform,
      thumbnail_url: null, reply_to_id: replyToId || null, reply_preview: null,
      reactions: [], is_mine: true,
      created_at: new Date().toISOString(), transcription: null,
      _uploading: true,
    }
    setMessages((prev) => [...prev, optimistic])
    try {
      const msg = await api.uploadVoiceMessage(activeSlug, blob, duration, waveform, replyToId)
      setMessages((prev) => {
        const updated = prev.map((m) => m.id === tempId ? msg : m)
        const seen = new Set<number>()
        return updated.filter((m) => { if (seen.has(m.id)) return false; seen.add(m.id); return true })
      })
    } catch (err: any) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId))
      toast.error(err?.message || (language === 'ru' ? 'Не удалось отправить' : 'Failed to send'))
    }
  }

  const handleVideoNoteSend = async (blob: Blob, duration: number, thumbnail: string, replyToId?: number) => {
    if (!activeSlug || !user) return
    const tempId = optimisticIdRef.current--
    const optimistic: ChannelMessageData = {
      id: tempId, channel_id: 0, sender_id: user.id,
      sender_name: user.name || 'Вы', sender_avatar: user.avatar_url || null,
      text: null, message_type: 'video_note',
      file_url: null, file_name: null, file_size: blob.size,
      file_content_type: 'video/webm', duration, waveform_data: null,
      thumbnail_url: thumbnail, reply_to_id: replyToId || null, reply_preview: null,
      reactions: [], is_mine: true,
      created_at: new Date().toISOString(), transcription: null,
      _uploading: true,
    }
    setMessages((prev) => [...prev, optimistic])
    try {
      const msg = await api.uploadVideoNote(activeSlug, blob, duration, thumbnail, replyToId)
      setMessages((prev) => {
        const updated = prev.map((m) => m.id === tempId ? msg : m)
        const seen = new Set<number>()
        return updated.filter((m) => { if (seen.has(m.id)) return false; seen.add(m.id); return true })
      })
    } catch (err: any) {
      setMessages((prev) => prev.filter((m) => m.id !== tempId))
      toast.error(err?.message || (language === 'ru' ? 'Не удалось отправить' : 'Failed to send'))
    }
  }

  const handleTranscribe = async (msgId: number) => {
    setMessages((prev) => prev.map((m) => m.id === msgId ? { ...m, _isTranscribing: true } : m))
    try {
      const transcription = await api.transcribeMessage(msgId)
      setMessages((prev) =>
        prev.map((m) => m.id === msgId ? { ...m, transcription, _isTranscribing: false } : m)
      )
    } catch (err: any) {
      setMessages((prev) => prev.map((m) => m.id === msgId ? { ...m, _isTranscribing: false } : m))
      toast.error(err?.message || (language === 'ru' ? 'Не удалось расшифровать' : 'Transcription failed'))
    }
  }

  const handleTranslate = async (msgId: number) => {
    const msg = messages.find((m) => m.id === msgId)
    if (!msg) return

    const hasContent = msg.text || msg.message_type === 'voice' || msg.message_type === 'video_note'
    if (!hasContent) return

    if (msg._translated) {
      setMessages((prev) =>
        prev.map((m) => m.id === msgId ? { ...m, _translated: false } : m)
      )
      return
    }

    if (msg._translatedText) {
      setMessages((prev) =>
        prev.map((m) => m.id === msgId ? { ...m, _translated: true } : m)
      )
      return
    }

    const targetLang = language === 'ru' ? 'ru' : 'en'
    setMessages((prev) => prev.map((m) => m.id === msgId ? { ...m, _isTranslating: true } : m))
    try {
      const result = await api.translateMessage(msgId, targetLang)
      const updates: Partial<ChannelMessageData> = {
        _translated: true,
        _translatedText: result.translated_text,
        _originalText: msg.text,
        _isTranslating: false,
      }
      if (result.transcription && !msg.transcription) {
        updates.transcription = result.transcription
      }
      setMessages((prev) =>
        prev.map((m) => m.id === msgId ? { ...m, ...updates } : m)
      )
    } catch (err: any) {
      setMessages((prev) => prev.map((m) => m.id === msgId ? { ...m, _isTranslating: false } : m))
      toast.error(err?.message || (language === 'ru' ? 'Не удалось перевести' : 'Translation failed'))
    }
  }

  const handleEdit = async (msgId: number, newText: string) => {
    try {
      await api.editChannelMessage(msgId, newText)
      setMessages((prev) =>
        prev.map((m) => m.id === msgId ? { ...m, text: newText } : m)
      )
    } catch (err: any) {
      toast.error(err?.message || (language === 'ru' ? 'Не удалось изменить' : 'Failed to edit'))
    }
  }

  const activeChannel = channels.find((c) => c.slug === activeSlug)

  const authLoading = !user && typeof localStorage !== 'undefined' && !!localStorage.getItem('auth_token')
  if (authLoading) {
    return (
      <div className="flex items-center justify-center h-[calc(100vh-4rem)]">
        <div className="animate-spin rounded-full size-8 border-b-2 border-primary" />
      </div>
    )
  }
  if (!isProUser(user)) return <ProLockedView />

  return (
    <div className="flex h-[calc(100vh-4rem)] bg-card overflow-hidden -m-4 -mb-20 md:-m-6 md:-mb-20 lg:-mb-4 pb-14 lg:pb-0">
      {/* Left: Channel list — full width on mobile when no channel selected */}
      <div className={cn(
        "w-full md:w-80 md:border-r shrink-0 md:block",
        activeSlug ? "hidden md:block" : "block"
      )}>
        {channelsLoading ? (
          <div className="flex items-center justify-center h-full">
            <div className="animate-spin rounded-full size-8 border-b-2 border-primary" />
          </div>
        ) : (
          <ChannelList
            channels={channels}
            activeSlug={activeSlug}
            onSelect={handleSelectChannel}
          />
        )}
      </div>

      {/* Right: Chat area */}
      <div className={cn(
        "flex-1 flex flex-col relative min-w-0",
        !activeSlug ? "hidden md:flex md:items-center md:justify-center" : "flex"
      )}>
        {activeChannel ? (
          <ChatArea
            channel={activeChannel}
            messages={messages}
            loading={loading}
            hasMore={hasMore}
            canPost={!activeChannel.admin_only || !!user?.is_admin}
            onLoadMore={handleLoadMore}
            onSend={handleSend}
            onFileUpload={handleFileUpload}
            onReaction={handleReaction}
            onDelete={handleDelete}
            onVoiceSend={handleVoiceSend}
            onVideoNoteSend={handleVideoNoteSend}
            onTranscribe={handleTranscribe}
            onTranslate={handleTranslate}
            onEdit={handleEdit}
            onRetractVote={handleRetractVote}
            onBack={() => { setActiveSlug(null); navigate('/channels', { replace: true }) }}
          />
        ) : (
          <div className="flex items-center justify-center h-full text-muted-foreground">
            <div className="text-center">
              <Hash className="size-12 mx-auto mb-4 opacity-20" />
              <p>{language === 'ru' ? 'Выберите канал' : 'Select a channel'}</p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
