import { useState, useEffect, useRef, useCallback } from 'react'
import { api, ChannelInfo, ChannelMessageData } from '@/src/lib/api'
import { adminApi } from '@/src/lib/adminApi'
import { useWs, useWsNotifStore, setActiveChannel, WsMessage } from '@/src/lib/useWebSocket'
import { Avatar, AvatarFallback, AvatarImage } from '@/src/components/ui/avatar'
import { Button } from '@/src/components/ui/button'
import { Badge } from '@/src/components/ui/badge'
import { cn } from '@/src/lib/utils'
import { toast } from 'sonner'
import {
  Brain, BookOpen, BookMarked, Library, Compass, GraduationCap, Award,
  Hash, Send, Paperclip, Smile, X, Reply, Trash2,
  FileText, Download, ChevronDown, Megaphone, Lock,
  Copy, SmilePlus, Languages, Pencil, ShieldBan, ShieldCheck, ChevronLeft, Plus, Briefcase,
  Radio, Camera, File, BarChart3, MapPin, Mic, Video, Users, Crown, Loader2, Search,
} from 'lucide-react'
import Picker from '@emoji-mart/react'
import emojiData from '@emoji-mart/data'
import emojiI18nRu from '@emoji-mart/data/i18n/ru.json'
import { VoiceMessageBubble } from '@/src/components/channels/VoiceMessageBubble'
import { VideoNoteBubble } from '@/src/components/channels/VideoNoteBubble'
import { MarkdownMessage } from '@/src/components/channels/MarkdownMessage'
import { hasMarkdown } from '@/src/components/channels/markdownUtils'
import VacancyPickerModal from '@/src/components/channels/VacancyPickerModal'
import VacancyCard from '@/src/components/channels/VacancyCard'
import { decodeVacancyCard, encodeVacancyCard, type VacancyCardData } from '@/src/components/channels/VacancyCard.codec'
import PollCard from '@/src/components/channels/PollCard'
import { decodePoll, encodePoll } from '@/src/components/channels/PollCard.codec'
import LocationCard from '@/src/components/channels/LocationCard'
import { decodeLocation, encodeLocation } from '@/src/components/channels/LocationCard.codec'
import PollCreateModal from '@/src/components/channels/PollCreateModal'
import LocationPickerModal from '@/src/components/channels/LocationPickerModal'
import MediaViewer from '@/src/components/channels/MediaViewer'
import { VoiceRecorder } from '@/src/components/channels/VoiceRecorder'
import { VideoNoteRecorder } from '@/src/components/channels/VideoNoteRecorder'
import { LiveStreamBar, LiveStreamPanel } from '@/src/components/channels/livestream'
import type { LiveStreamSession } from '@/src/lib/api'

const TRAJECTORY_BOT_ID = 'trajectory-official'

const DIRECTION_ICONS: Record<string, typeof Brain> = {
  announcements: Megaphone,
  course_bs_2: BookOpen, course_bs_3: BookMarked, course_bs_4: Library,
  course_spec_5: Compass, course_mag_1: GraduationCap, course_mag_2: Award,
  course_graduates: Briefcase, general: Hash,
}

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😥', '🙏', '🔥']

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

function formatPreview(text: string | null | undefined): string {
  if (!text) return ''
  if (text.startsWith('__VACANCY__')) return '💼 Вакансия'
  if (text.startsWith('__POLL__')) return '📊 Опрос'
  if (text.startsWith('__LOCATION__')) return '📍 Местоположение'
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/`(.+?)`/g, '$1')
    .replace(/~~(.+?)~~/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\[(.+?)\]\(.+?\)/g, '$1')
}

function formatTime(d: string | null) {
  if (!d) return ''
  return new Date(d).toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' })
}

function formatDate(d: string | null) {
  if (!d) return ''
  const dt = new Date(d)
  const today = new Date()
  if (dt.toDateString() === today.toDateString()) return 'Сегодня'
  const yest = new Date(today); yest.setDate(today.getDate() - 1)
  if (dt.toDateString() === yest.toDateString()) return 'Вчера'
  return dt.toLocaleDateString('ru', { day: 'numeric', month: 'long' })
}

function groupByDate(msgs: ChannelMessageData[]) {
  const groups: { date: string; messages: ChannelMessageData[] }[] = []
  let cur = ''
  for (const m of msgs) {
    const d = formatDate(m.created_at)
    if (d !== cur) { cur = d; groups.push({ date: d, messages: [m] }) }
    else groups[groups.length - 1].messages.push(m)
  }
  return groups
}

function isImage(ct: string | null) { return ct?.startsWith('image/') ?? false }
function fmtSize(b: number | null) {
  if (!b) return ''
  if (b < 1024) return `${b} B`
  if (b < 1048576) return `${(b / 1024).toFixed(1)} KB`
  return `${(b / 1048576).toFixed(1)} MB`
}

// ---------- Channel sidebar ----------

function AdminChannelList({
  channels, activeSlug, onSelect,
}: {
  channels: ChannelInfo[]
  activeSlug: string | null
  onSelect: (slug: string) => void
}) {
  const { unreadChannels } = useWsNotifStore()
  return (
    <div className="flex flex-col h-full">
      <div className="h-14 px-4 border-b flex flex-col justify-center shrink-0">
        <h2 className="font-bold text-sm leading-tight">Сообщество</h2>
        <p className="text-xs text-muted-foreground">Отвечай от имени «Траектории»</p>
      </div>
      <div className="flex-1 overflow-y-auto">
        {channels.map((ch) => {
          const Icon = DIRECTION_ICONS[ch.slug] || Hash
          const isActive = ch.slug === activeSlug
          const unread = unreadChannels[ch.slug] || 0
          return (
            <button type="button" key={ch.slug} onClick={() => onSelect(ch.slug)} className={cn(
              "w-full flex items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/50",
              isActive && "bg-accent",
            )}>
              <div className={cn(
                "size-10 rounded-lg flex items-center justify-center shrink-0",
                isActive ? "bg-primary text-primary-foreground" : "bg-muted",
              )}>
                <Icon className="size-5" />
              </div>
              <div className="flex-1 min-w-0">
                <div className="flex items-center justify-between">
                  <span className={cn("font-medium text-sm truncate flex items-center gap-1", isActive && "text-foreground")}>
                    {ch.name}
                    {ch.admin_only && <Lock className="size-3 opacity-50" />}
                  </span>
                  {ch.last_message_at && (
                    <span className="text-[10px] text-muted-foreground ml-2">{formatTime(ch.last_message_at)}</span>
                  )}
                </div>
                <div className="flex items-center justify-between mt-0.5">
                  <p className="text-xs text-muted-foreground truncate">{formatPreview(ch.last_message) || 'Нет сообщений'}</p>
                  {unread > 0 && (
                    <Badge className="ml-2 h-5 min-w-[20px] px-1.5 text-[10px] bg-primary">{unread > 99 ? '99+' : unread}</Badge>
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

// ---------- Admin context menu ----------

function AdminCtxMenu({
  x, y, msg, onClose, onReply, onDelete, onCopy, onTranslate, onEdit, onBan, onUnban, isBanned,
}: {
  x: number; y: number; msg: ChannelMessageData
  onClose: () => void; onReply: () => void; onDelete: () => void
  onCopy: () => void; onTranslate: () => void; onEdit: () => void
  onBan: () => void; onUnban: () => void; isBanned: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const h = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) onClose() }
    document.addEventListener('mousedown', h)
    return () => document.removeEventListener('mousedown', h)
  }, [onClose])

  const cx = Math.min(x, window.innerWidth - 200)
  const cy = Math.min(y, window.innerHeight - 280)
  const isBot = msg.sender_id === TRAJECTORY_BOT_ID

  return (
    <div ref={ref} style={{ position: 'fixed', left: Math.max(8, cx), top: Math.max(8, cy), zIndex: 50 }}
      className="bg-card border rounded-xl shadow-xl py-1.5 min-w-[190px] animate-in zoom-in-95 duration-100"
    >
      <button type="button" onClick={() => { onReply(); onClose() }} className="w-full flex items-center gap-3 px-4 py-2 text-sm hover:bg-accent">
        <Reply className="size-4 text-muted-foreground" /> Ответить
      </button>
      {(msg.text || msg.message_type === 'voice' || msg.message_type === 'video_note') && (
        <button type="button" onClick={() => { onTranslate(); onClose() }} className="w-full flex items-center gap-3 px-4 py-2 text-sm hover:bg-accent">
          <Languages className="size-4 text-muted-foreground" />
          {msg._translated ? 'Показать оригинал' : 'Перевести'}
        </button>
      )}
      {msg.text && (
        <button type="button" onClick={() => { onCopy(); onClose() }} className="w-full flex items-center gap-3 px-4 py-2 text-sm hover:bg-accent">
          <Copy className="size-4 text-muted-foreground" /> Копировать
        </button>
      )}
      {msg.is_mine && msg.text && (
        <button type="button" onClick={() => { onEdit(); onClose() }} className="w-full flex items-center gap-3 px-4 py-2 text-sm hover:bg-accent">
          <Pencil className="size-4 text-muted-foreground" /> Редактировать
        </button>
      )}
      {!isBot && (
        <>
          <div className="border-t my-1" />
          {isBanned ? (
            <button type="button" onClick={() => { onUnban(); onClose() }} className="w-full flex items-center gap-3 px-4 py-2 text-sm hover:bg-accent text-green-600">
              <ShieldCheck className="size-4" /> Разблокировать
            </button>
          ) : (
            <button type="button" onClick={() => { onBan(); onClose() }} className="w-full flex items-center gap-3 px-4 py-2 text-sm hover:bg-accent text-orange-500">
              <ShieldBan className="size-4" /> Заблокировать
            </button>
          )}
        </>
      )}
      <div className="border-t my-1" />
      <button type="button" onClick={() => { onDelete(); onClose() }} className="w-full flex items-center gap-3 px-4 py-2 text-sm hover:bg-accent text-destructive">
        <Trash2 className="size-4" /> Удалить
      </button>
    </div>
  )
}

// ---------- Ban confirmation ----------

function BanDialog({ senderName, onConfirm, onCancel }: {
  senderName: string; onConfirm: (reason: string) => void; onCancel: () => void
}) {
  const [reason, setReason] = useState('')
  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50"
      role="button" tabIndex={0} aria-label="Close" onClick={onCancel}
      onKeyDown={e => e.key === 'Escape' && onCancel()}
    >
      <div className="bg-card rounded-2xl p-6 w-[90%] max-w-sm shadow-2xl space-y-4"
        role="dialog" onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}
      >
        <div>
          <h3 className="font-semibold">Заблокировать в канале?</h3>
          <p className="text-sm text-muted-foreground mt-1">
            <span className="font-medium text-foreground">{senderName}</span> не сможет писать в этом канале.
          </p>
        </div>
        <input aria-label="Причина (необязательно)"
          className="w-full bg-muted rounded-lg px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30"
          placeholder="Причина (необязательно)"
          value={reason}
          onChange={e => setReason(e.target.value)}
          // react-doctor-disable-next-line react-doctor/no-cascading-set-state
          onKeyDown={e => e.key === 'Enter' && onConfirm(reason)}
        />
        <div className="flex gap-3">
          <Button variant="outline" className="flex-1" onClick={onCancel}>Отмена</Button>
          <Button className="flex-1 bg-orange-500 hover:bg-orange-600 text-white" onClick={() => onConfirm(reason)}>
            Заблокировать
          </Button>
        </div>
      </div>
    </div>
  )
}

// ---------- Admin message bubble ----------

function AdminMsgBubble({
  msg, bannedIds, onReaction, onReply, onDelete, onTranscribe, onTranslate, onEdit, onBanRequest,
  onMediaOpen,
}: {
  msg: ChannelMessageData
  bannedIds: Set<string>
  onReaction: (id: number, emoji: string, reacted: boolean) => void
  onReply: (m: ChannelMessageData) => void
  onDelete: (id: number) => void
  onTranscribe: (id: number) => void
  onTranslate: (id: number) => void
  onEdit: (id: number, text: string) => void
  onBanRequest: (msg: ChannelMessageData) => void
  onMediaOpen?: (media: { url: string; type: 'image' | 'video'; name?: string }) => void
}) {
  const isOwn = msg.sender_id === TRAJECTORY_BOT_ID || msg.is_mine
  const [bs, setBs] = useState({
    hovered: false, showReactions: false, showPicker: false,
    showTranscription: false, ctxMenu: null as { x: number; y: number } | null,
    isEditing: false, editText: '',
  })
  const editRef = useRef<HTMLTextAreaElement>(null)

  const set = (patch: Partial<typeof bs>) => setBs(s => ({ ...s, ...patch }))

  const handleCtx = (e: React.MouseEvent) => { e.preventDefault(); set({ ctxMenu: { x: e.clientX, y: e.clientY } }) }
  const handleCopy = () => { if (msg.text) navigator.clipboard.writeText(msg.text).catch(() => {}) }

  const longPressTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const touchMoved = useRef(false)
  const handleTouchStart = (e: React.TouchEvent) => {
    touchMoved.current = false
    const touch = e.touches[0]
    longPressTimer.current = setTimeout(() => {
      if (!touchMoved.current) {
        window.getSelection()?.removeAllRanges()
        set({ ctxMenu: { x: touch.clientX, y: touch.clientY } })
      }
    }, 400)
  }
  const handleTouchMove = () => { touchMoved.current = true; if (longPressTimer.current) { clearTimeout(longPressTimer.current); longPressTimer.current = null } }
  const handleTouchEnd = () => { if (longPressTimer.current) { clearTimeout(longPressTimer.current); longPressTimer.current = null } }

  const startEdit = () => {
    if (!msg.text) return
    set({ editText: msg.text, isEditing: true })
    setTimeout(() => editRef.current?.focus(), 0)
  }

  const confirmEdit = () => {
    const t = bs.editText.trim()
    if (t && t !== msg.text) onEdit(msg.id, t)
    set({ isEditing: false })
  }

  const initials = msg.sender_name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
  const isVoice = msg.message_type === 'voice'
  const isVideo = msg.message_type === 'video_note'
  const isBanned = bannedIds.has(msg.sender_id)

  if (isVideo) {
    return (
      <div id={`ch-msg-${msg.id}`}
        className={cn("flex gap-2.5 group px-4 py-1 hover:bg-muted/30 transition-colors select-none", isOwn && "flex-row-reverse")}
        style={{ WebkitTouchCallout: 'none' } as any}
        onMouseEnter={() => set({ hovered: true })}
        onMouseLeave={() => set({ hovered: false, showReactions: false, showPicker: false })}
        onContextMenu={handleCtx}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
      >
        {bs.ctxMenu && (
          <AdminCtxMenu x={bs.ctxMenu.x} y={bs.ctxMenu.y} msg={msg}
            onClose={() => set({ ctxMenu: null })} onReply={() => onReply(msg)}
            onDelete={() => onDelete(msg.id)} onCopy={handleCopy}
            onTranslate={() => onTranslate(msg.id)} onEdit={startEdit}
            onBan={() => onBanRequest(msg)} onUnban={() => {}} isBanned={isBanned}
          />
        )}
        {!isOwn && (
          <Avatar className="size-8 mt-1 shrink-0">
            {msg.sender_avatar && <AvatarImage src={msg.sender_avatar} />}
            <AvatarFallback className="text-[10px]">{initials}</AvatarFallback>
          </Avatar>
        )}
        <div className={cn("relative", isOwn && "items-end")}>
          {!isOwn && (
            <span className={cn("text-xs font-medium mb-0.5 block", isBanned ? "text-orange-500" : "text-primary")}>
              {msg.sender_name}
            </span>
          )}
          <VideoNoteBubble videoUrl={msg.file_url || ''} duration={msg.duration || 0}
            thumbnail={msg.thumbnail_url} isOwn={isOwn}
            transcription={bs.showTranscription ? msg.transcription : null}
            isTranscribing={msg._isTranscribing} isTranslating={msg._isTranslating}
            onTranscribe={() => {
              if (msg.transcription) set({ showTranscription: !bs.showTranscription })
              else { set({ showTranscription: true }); onTranscribe(msg.id) }
            }}
          />
          <p className={cn("text-[10px] mt-0.5 px-1", isOwn ? "text-right text-muted-foreground" : "text-muted-foreground")}>
            {formatTime(msg.created_at)}
          </p>
          <ReactionBar msg={msg} isOwn={isOwn} bs={bs} set={set} onReaction={onReaction} />
        </div>
      </div>
    )
  }

  return (
    <div id={`ch-msg-${msg.id}`}
      className={cn("flex gap-2.5 group px-4 py-1 hover:bg-muted/30 transition-colors select-none", isOwn && "flex-row-reverse")}
      style={{ WebkitTouchCallout: 'none' } as any}
      onMouseEnter={() => set({ hovered: true })}
      onMouseLeave={() => set({ hovered: false, showReactions: false, showPicker: false })}
      onContextMenu={handleCtx}
      onTouchStart={handleTouchStart}
      onTouchMove={handleTouchMove}
      onTouchEnd={handleTouchEnd}
    >
      {bs.ctxMenu && (
        <AdminCtxMenu x={bs.ctxMenu.x} y={bs.ctxMenu.y} msg={msg}
          onClose={() => set({ ctxMenu: null })} onReply={() => onReply(msg)}
          onDelete={() => onDelete(msg.id)} onCopy={handleCopy}
          onTranslate={() => onTranslate(msg.id)} onEdit={startEdit}
          onBan={() => onBanRequest(msg)} onUnban={() => {}} isBanned={isBanned}
        />
      )}
      {!isOwn && (
        <Avatar className="size-8 mt-1 shrink-0">
          {msg.sender_avatar && <AvatarImage src={msg.sender_avatar} />}
          <AvatarFallback className="text-[10px]">{initials}</AvatarFallback>
        </Avatar>
      )}
      <div className={cn("max-w-[70%] min-w-[120px] relative", isOwn && "items-end")}>
        {!isOwn && (
          <span className={cn("text-xs font-medium mb-0.5 block", isBanned ? "text-orange-500" : "text-primary")}>
            {msg.sender_name}
          </span>
        )}
        {(() => {
          const rawText = msg.text || null
          const display = rawText ? (msg._translated && msg._translatedText ? msg._translatedText : rawText) : null
          const vacancy = display ? decodeVacancyCard(display) : null
          const poll = rawText && !isVoice && !bs.isEditing ? decodePoll(rawText) : null
          const location = display && !isVoice && !bs.isEditing ? decodeLocation(rawText!) : null
          if (vacancy) {
            return (
              <div>
                <VacancyCard data={vacancy} isOwn={isOwn} />
                <p className={cn("text-[10px] mt-0.5 px-1", isOwn ? "text-right text-muted-foreground" : "text-muted-foreground")}>
                  {formatTime(msg.created_at)}
                </p>
              </div>
            )
          }
          if (poll) {
            return (
              <div>
                <PollCard data={poll} messageId={msg.id} isOwn={isOwn} />
                <p className={cn("text-[10px] mt-0.5 px-1", isOwn ? "text-right text-muted-foreground" : "text-muted-foreground")}>
                  {formatTime(msg.created_at)}
                </p>
              </div>
            )
          }
          if (location) {
            return (
              <div>
                <LocationCard data={location} isOwn={isOwn} />
                <p className={cn("text-[10px] mt-0.5 px-1", isOwn ? "text-right text-muted-foreground" : "text-muted-foreground")}>
                  {formatTime(msg.created_at)}
                </p>
              </div>
            )
          }
          const isVideoFile = msg.file_content_type?.startsWith('video/') ?? false
          return (
            <div className={cn("rounded-2xl px-3.5 py-2",
              isOwn ? "bg-primary text-primary-foreground rounded-tr-sm" : "bg-muted rounded-tl-sm"
            )}>
              {msg.reply_preview && (
                <div className={cn("text-[11px] border-l-2 pl-2 mb-1.5 opacity-70 line-clamp-1",
                  isOwn ? "border-primary-foreground/50" : "border-primary"
                )}>{msg.reply_preview}</div>
              )}
              {isVoice && msg.file_url && (
                <VoiceMessageBubble audioUrl={msg.file_url} duration={msg.duration || 0}
                  waveformData={msg.waveform_data || []} isOwn={isOwn}
                  transcription={bs.showTranscription ? msg.transcription : null}
                  isTranscribing={msg._isTranscribing} isTranslating={msg._isTranslating}
                  onTranscribe={() => {
                    if (msg.transcription) set({ showTranscription: !bs.showTranscription })
                    else { set({ showTranscription: true }); onTranscribe(msg.id) }
                  }}
                />
              )}
              {!isVoice && display && !bs.isEditing && (
                hasMarkdown(display)
                  ? <MarkdownMessage content={display} isOwn={isOwn} />
                  : <p className="text-sm whitespace-pre-wrap break-words">{display}</p>
              )}
              {bs.isEditing && (
                <InlineEditor text={bs.editText} isOwn={isOwn}
                  onChange={t => set({ editText: t })}
                  onConfirm={confirmEdit} onCancel={() => set({ isEditing: false })}
                  ref={editRef}
                />
              )}
              {!isVoice && msg.file_url && msg.file_content_type && isImage(msg.file_content_type) && (
                <button type="button" className="block mt-1 cursor-pointer"
                  onClick={() => onMediaOpen?.({ url: msg.file_url!, type: 'image', name: msg.file_name || undefined })}>
                  <img src={msg.file_url} alt={msg.file_name || 'image'} className="rounded-lg max-w-full max-h-[300px] object-cover" />
                </button>
              )}
              {!isVoice && msg.file_url && msg.file_content_type && isVideoFile && (
                <button type="button" aria-label="Открыть видео" className="block mt-1 cursor-pointer relative group"
                  onClick={() => onMediaOpen?.({ url: msg.file_url!, type: 'video', name: msg.file_name || undefined })}>
                  <video aria-label="Видео" src={msg.file_url} className="rounded-lg max-w-full max-h-[300px] object-cover" muted preload="metadata" ><track kind="captions" /></video>
                  <div className="absolute inset-0 flex items-center justify-center bg-black/20 rounded-lg group-hover:bg-black/30 transition-colors">
                    <div className="size-10 rounded-full bg-white/80 flex items-center justify-center">
                      <div className="size-0 border-t-[6px] border-b-[6px] border-l-[10px] border-transparent border-l-black/70 ml-0.5" />
                    </div>
                  </div>
                </button>
              )}
              {!isVoice && msg.file_url && msg.file_content_type && !isImage(msg.file_content_type) && !isVideoFile && (
                <a href={msg.file_url} target="_blank" rel="noopener noreferrer"
                  className={cn("flex items-center gap-2 mt-1 p-2 rounded-lg transition-colors",
                    isOwn ? "bg-primary-foreground/10 hover:bg-primary-foreground/20" : "bg-background/50 hover:bg-background/80"
                  )}>
                  <FileText className="size-5 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <p className="text-xs font-medium truncate">{msg.file_name}</p>
                    <p className="text-[10px] opacity-60">{fmtSize(msg.file_size)}</p>
                  </div>
                  <Download className="size-4 opacity-60" />
                </a>
              )}
              <p className={cn("text-[10px] mt-1 text-right", isOwn ? "text-primary-foreground/60" : "text-muted-foreground")}>
                {formatTime(msg.created_at)}
              </p>
            </div>
          )
        })()}
        <ReactionBar msg={msg} isOwn={isOwn} bs={bs} set={set} onReaction={onReaction} />
      </div>
    </div>
  )
}

// ---------- Inline editor ----------

interface InlineEditorProps {
  text: string
  isOwn: boolean
  onChange: (t: string) => void
  onConfirm: () => void
  onCancel: () => void
  ref?: React.Ref<HTMLTextAreaElement>
}

function InlineEditor({ text, isOwn, onChange, onConfirm, onCancel, ref }: InlineEditorProps) {
  return (
  <div className="flex flex-col gap-1.5">
    <textarea aria-label="Поле ввода"
      ref={ref} value={text}
      onChange={e => onChange(e.target.value)}
      onKeyDown={e => {
        if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); onConfirm() }
        if (e.key === 'Escape') onCancel()
      }}
      className={cn("w-full resize-none rounded-lg px-2.5 py-1.5 text-sm focus:outline-none focus:ring-1",
        isOwn ? "bg-primary-foreground/15 text-primary-foreground focus:ring-primary-foreground/30"
          : "bg-background/80 text-foreground focus:ring-primary/30"
      )}
      rows={Math.min(text.split('\n').length + 1, 6)}
    />
    <div className="flex items-center gap-1.5 justify-end">
      <button type="button" onClick={onCancel}
        className={cn("px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors",
          isOwn ? "text-primary-foreground/60 hover:bg-primary-foreground/10" : "text-muted-foreground hover:bg-muted"
        )}>Отмена</button>
      <button type="button" onClick={onConfirm}
        className={cn("px-2.5 py-1 rounded-md text-[11px] font-medium transition-colors",
          isOwn ? "bg-primary-foreground/20 text-primary-foreground hover:bg-primary-foreground/30"
            : "bg-primary/10 text-primary hover:bg-primary/20"
        )}>Сохранить</button>
    </div>
  </div>
  )
}

// ---------- Reaction bar (shared between bubble types) ----------

function ReactionBar({
  msg, isOwn, bs, set, onReaction,
}: {
  msg: ChannelMessageData; isOwn: boolean
  bs: { hovered: boolean; showReactions: boolean; showPicker: boolean }
  set: (p: object) => void
  onReaction: (id: number, emoji: string, reacted: boolean) => void
}) {
  return (
    <>
      {bs.hovered && !bs.showReactions && (
        <div className={cn("absolute z-20 top-0", isOwn ? "-left-9" : "-right-9")}>
          <button type="button" onClick={() => set({ showReactions: true })}
            className="size-7 rounded-full bg-card border shadow-md flex items-center justify-center hover:bg-accent">
            <SmilePlus className="size-4 text-muted-foreground" />
          </button>
        </div>
      )}
      {bs.showReactions && (
        <div className={cn("absolute z-20 -top-10 flex items-center gap-0.5 bg-card border rounded-full shadow-lg px-1.5 py-1",
          isOwn ? "right-0" : "left-0"
        )}>
          {QUICK_REACTIONS.map(e => (
            <button type="button" key={e} onClick={() => { onReaction(msg.id, e, false); set({ showReactions: false, hovered: false }) }}
              className="text-lg hover:scale-125 transition-transform px-0.5">{e}</button>
          ))}
          <div className="w-px h-5 bg-border mx-0.5" />
          <button type="button" onClick={() => set({ showPicker: true, showReactions: false })}
            className="size-7 flex items-center justify-center rounded-full hover:bg-muted">
            <Plus className="size-4 text-muted-foreground" />
          </button>
        </div>
      )}
      {bs.showPicker && (
        <div className={cn("absolute z-50 bottom-0", isOwn ? "right-0 translate-x-1/2" : "left-0 -translate-x-1/2")}>
          <Picker data={emojiData} i18n={emojiI18nRu}
            onEmojiSelect={(e: any) => { onReaction(msg.id, e.native, false); set({ showPicker: false, showReactions: false, hovered: false }) }}
            theme="auto" locale="ru" previewPosition="none" skinTonePosition="none" maxFrequentRows={1} perLine={8}
          />
        </div>
      )}
      {msg.reactions.length > 0 && (
        <div className={cn("flex flex-wrap gap-1 mt-1", isOwn && "justify-end")}>
          {msg.reactions.map(r => (
            <button type="button" key={r.emoji} onClick={() => onReaction(msg.id, r.emoji, r.reacted)}
              className={cn("inline-flex items-center gap-1 px-1.5 py-0.5 rounded-full text-xs border transition-colors",
                r.reacted ? "bg-primary/10 border-primary/30 text-primary" : "bg-muted border-transparent hover:border-border"
              )}>
              <span>{r.emoji}</span><span className="text-[10px] font-medium">{r.count}</span>
            </button>
          ))}
        </div>
      )}
    </>
  )
}

// ---------- Channel admin panel ----------

type ChannelAdminInfo = { user_id: string; name: string; avatar_url: string | null; granted_at: string | null }
type ChannelMemberInfo = { user_id: string; name: string; avatar_url: string | null; message_count: number; is_banned: boolean }

function ChannelAdminPanel({ channelId, onClose }: { channelId: number; onClose: () => void }) {
  const [st, setSt] = useState({
    admins: [] as ChannelAdminInfo[],
    members: [] as ChannelMemberInfo[],
    search: '',
    loading: true,
  })

  // react-doctor-disable-next-line react-doctor/no-cascading-set-state
  useEffect(() => {
    Promise.all([
      adminApi.getChannelAdmins(channelId),
      adminApi.getChannelMembers(channelId),
    ]).then(([a, m]) => {
      setSt(s => ({ ...s, admins: a, members: m as unknown as ChannelMemberInfo[], loading: false }))
    }).catch(() => setSt(s => ({ ...s, loading: false })))
  }, [channelId])

  const adminIds = new Set(st.admins.map(a => a.user_id))
  const filtered = st.members.filter(m =>
    !adminIds.has(m.user_id) && m.name.toLowerCase().includes(st.search.toLowerCase()),
  )

  const handleAssign = async (userId: string) => {
    try {
      await adminApi.assignChannelAdmin(channelId, userId)
      const member = st.members.find(m => m.user_id === userId)
      if (member) {
        setSt(s => ({ ...s, admins: [...s.admins, { user_id: userId, name: member.name, avatar_url: member.avatar_url, granted_at: new Date().toISOString() }] }))
      }
      toast.success('Назначен админом канала')
    } catch { toast.error('Ошибка') }
  }

  const handleRemove = async (userId: string) => {
    try {
      await adminApi.removeChannelAdmin(channelId, userId)
      setSt(s => ({ ...s, admins: s.admins.filter(a => a.user_id !== userId) }))
      toast.success('Снят с админа канала')
    } catch { toast.error('Ошибка') }
  }

  return (
    <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/50"
      role="button" tabIndex={0} aria-label="Close" onClick={onClose}
      onKeyDown={e => e.key === 'Escape' && onClose()}>
      <div className="bg-card rounded-2xl w-[90%] max-w-md shadow-2xl max-h-[80vh] flex flex-col"
        role="dialog" onClick={e => e.stopPropagation()} onKeyDown={e => e.stopPropagation()}>
        <div className="flex items-center justify-between px-5 py-4 border-b shrink-0">
          <h3 className="font-semibold flex items-center gap-2">
            <Crown className="size-4 text-yellow-500" /> Админы канала
          </h3>
          <button type="button" onClick={onClose} className="size-7 flex items-center justify-center rounded-full hover:bg-muted">
            <X className="size-4" />
          </button>
        </div>

        {st.loading ? (
          <div className="flex items-center justify-center py-12">
            <Loader2 className="size-6 animate-spin text-muted-foreground" />
          </div>
        ) : (
          <div className="flex-1 overflow-y-auto">
            {st.admins.length > 0 && (
              <div className="px-5 py-3">
                <p className="text-xs font-medium text-muted-foreground mb-2">Текущие админы</p>
                {st.admins.map(a => (
                  <div key={a.user_id} className="flex items-center gap-3 py-2">
                    <Avatar className="size-8">
                      {a.avatar_url && <AvatarImage src={a.avatar_url} />}
                      <AvatarFallback className="text-[10px]">{a.name.slice(0, 2).toUpperCase()}</AvatarFallback>
                    </Avatar>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm font-medium truncate">{a.name}</p>
                      <p className="text-[10px] text-muted-foreground">
                        <Crown className="size-3 inline text-yellow-500 mr-0.5" /> Админ канала
                      </p>
                    </div>
                    <button type="button" onClick={() => handleRemove(a.user_id)}
                      className="text-xs text-red-500 hover:underline shrink-0">Снять</button>
                  </div>
                ))}
              </div>
            )}
            <div className="px-5 py-3 border-t">
              <p className="text-xs font-medium text-muted-foreground mb-2">Назначить админа</p>
              <div className="relative mb-3">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 size-4 text-muted-foreground" />
                <input aria-label="Поиск по имени..." value={st.search} onChange={e => setSt(s => ({ ...s, search: e.target.value }))}
                  placeholder="Поиск по имени..."
                  className="w-full bg-muted rounded-lg pl-9 pr-3 py-2 text-sm outline-none" />
              </div>
              {filtered.length === 0 && (
                <p className="text-xs text-muted-foreground text-center py-4">Нет подходящих участников</p>
              )}
              {filtered.slice(0, 20).map(m => (
                <div key={m.user_id} className="flex items-center gap-3 py-2">
                  <Avatar className="size-8">
                    {m.avatar_url && <AvatarImage src={m.avatar_url} />}
                    <AvatarFallback className="text-[10px]">{m.name.slice(0, 2).toUpperCase()}</AvatarFallback>
                  </Avatar>
                  <div className="flex-1 min-w-0">
                    <p className="text-sm font-medium truncate">{m.name}</p>
                    <p className="text-[10px] text-muted-foreground">{m.message_count} сообщ.</p>
                  </div>
                  <button type="button" onClick={() => handleAssign(m.user_id)}
                    className="text-xs text-primary hover:underline shrink-0">Назначить</button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  )
}

// ---------- Broadcast block button ----------

function BroadcastBlockBtn({ channelId }: { channelId: number }) {
  const [blocked, setBlocked] = useState(false)
  const toggle = async () => {
    if (blocked) {
      await adminApi.unblockBroadcast(channelId)
      setBlocked(false)
      toast.success('Трансляция разблокирована')
    } else {
      await adminApi.blockBroadcast(channelId, 'Заблокировано администратором')
      setBlocked(true)
      toast.success('Трансляция заблокирована')
    }
  }
  return (
    <button type="button" onClick={toggle} title={blocked ? 'Разблокировать трансляцию' : 'Заблокировать трансляцию'}
      className={cn("size-8 flex items-center justify-center rounded-full hover:bg-muted transition-colors shrink-0",
        blocked ? "text-red-500" : "text-muted-foreground")}>
      <Radio className="size-4" />
    </button>
  )
}

// ---------- Admin chat area ----------

function AdminChatArea({
  channel, messages, loading, hasMore, bannedIds,
  onLoadMore, onSend, onFileUpload, onReaction, onDelete, onTranscribe, onTranslate, onEdit,
  onBanRequest, onVoiceSend, onVideoNoteSend, onBack,
  liveStream, showLivePanel, onLivePanelToggle, onStreamStarted, onStreamEnded,
}: {
  channel: ChannelInfo
  messages: ChannelMessageData[]
  loading: boolean; hasMore: boolean
  bannedIds: Set<string>
  onLoadMore: () => void
  onSend: (text: string, replyToId?: number) => void
  onFileUpload: (file: File, replyToId?: number) => void
  onReaction: (id: number, emoji: string, reacted: boolean) => void
  onDelete: (id: number) => void
  onTranscribe: (id: number) => void
  onTranslate: (id: number) => void
  onEdit: (id: number, text: string) => void
  onBanRequest: (msg: ChannelMessageData) => void
  onVoiceSend: (blob: Blob, duration: number, waveform: number[], replyToId?: number) => void
  onVideoNoteSend: (blob: Blob, duration: number, thumbnail: string, replyToId?: number) => void
  onBack?: () => void
  liveStream: LiveStreamSession | null
  showLivePanel: boolean
  onLivePanelToggle: (show: boolean) => void
  onStreamStarted: (session: LiveStreamSession) => void
  onStreamEnded: () => void
}) {
  const [cp, setCp] = useState({
    text: '', replyTo: null as ChannelMessageData | null,
    showScrollDown: false, showPicker: false, showVacancyPicker: false,
    pendingVacancy: null as VacancyCardData | null,
    pendingFiles: [] as File[],
    showPlusMenu: false, showPollCreate: false, showLocationPicker: false,
    recordingMode: 'none' as 'none' | 'voice' | 'video',
    mediaMode: 'mic' as 'mic' | 'video',
    mediaViewer: null as { url: string; type: 'image' | 'video'; name?: string } | null,
    showAdminPanel: false,
  })
  const { text, replyTo, showScrollDown, showPicker, showVacancyPicker, pendingVacancy, pendingFiles } = cp
  const { showPlusMenu, showPollCreate, showLocationPicker, recordingMode } = cp
  const set = (p: Partial<typeof cp>) => setCp(s => ({ ...s, ...p }))
  const setPendingFiles = (v: File[] | ((p: File[]) => File[])) => setCp(s => ({ ...s, pendingFiles: typeof v === 'function' ? v(s.pendingFiles) : v }))

  const fileInputRef = useRef<HTMLInputElement>(null)
  const photoInputRef = useRef<HTMLInputElement>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const endRef = useRef<HTMLDivElement>(null)
  const taRef = useRef<HTMLTextAreaElement>(null)
  const atBottomRef = useRef(true)
  const mediaClickTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const Icon = DIRECTION_ICONS[channel.slug] || Hash
  const groups = groupByDate(messages)

  const scrollToBottom = useCallback(() => endRef.current?.scrollIntoView({ behavior: 'smooth' }), [])

  useEffect(() => {
    if (atBottomRef.current) endRef.current?.scrollIntoView({ behavior: 'auto' })
  }, [messages.length])

  const handleScroll = () => {
    const el = scrollRef.current; if (!el) return
    const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 100
    atBottomRef.current = atBottom
    set({ showScrollDown: !atBottom })
    if (el.scrollTop < 100 && hasMore && !loading) onLoadMore()
  }

  const handleSend = () => {
    const hasContent = pendingVacancy || pendingFiles.length > 0 || text.trim()
    if (!hasContent) return
    if (pendingVacancy) onSend(encodeVacancyCard(pendingVacancy), replyTo?.id)
    if (pendingFiles.length > 0) {
      const caption = !pendingVacancy ? text.trim() : undefined
      pendingFiles.forEach((f) => onFileUpload(f, replyTo?.id))
    } else if (text.trim()) {
      onSend(text.trim(), replyTo?.id)
    }
    set({ text: '', pendingVacancy: null, pendingFiles: [], replyTo: null })
    atBottomRef.current = true
    setTimeout(scrollToBottom, 50)
  }

  const handleSendLocation = (lat: number, lng: number, address?: string) => {
    onSend(encodeLocation({ lat, lng, address }), replyTo?.id)
    set({ replyTo: null, showLocationPicker: false })
  }

  const handleMediaClick = () => {
    if (mediaClickTimer.current) {
      clearTimeout(mediaClickTimer.current)
      mediaClickTimer.current = null
      set({ mediaMode: cp.mediaMode === 'mic' ? 'video' : 'mic' })
      return
    }
    mediaClickTimer.current = setTimeout(() => {
      mediaClickTimer.current = null
      set({ recordingMode: cp.mediaMode === 'mic' ? 'voice' : 'video' })
    }, 300)
  }

  const autoResize = () => {
    const el = taRef.current; if (!el) return
    el.style.height = 'auto'
    el.style.height = Math.min(el.scrollHeight, 160) + 'px'
  }

  return (
    <div className="flex flex-col h-full">
      <div className="h-14 flex items-center gap-3 px-4 border-b shrink-0">
        {onBack && (
          <button type="button" onClick={onBack} className="md:hidden size-8 flex items-center justify-center rounded-full hover:bg-muted -ml-1">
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
          <p className="text-[11px] text-primary font-medium">Отвечаете от имени «Траектории»</p>
        </div>
        <button type="button" onClick={() => set({ showAdminPanel: true })} title="Админы канала"
          className="size-8 flex items-center justify-center rounded-full hover:bg-muted transition-colors shrink-0 text-muted-foreground">
          <Crown className="size-4" />
        </button>
        <BroadcastBlockBtn channelId={channel.id} />
      </div>

      {cp.showAdminPanel && (
        <ChannelAdminPanel channelId={channel.id} onClose={() => set({ showAdminPanel: false })} />
      )}

      {liveStream && !showLivePanel && (
        <LiveStreamBar
          title={liveStream.title}
          viewerCount={liveStream.viewer_count}
          ru
          onClick={() => onLivePanelToggle(true)}
        />
      )}
      {showLivePanel && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4 animate-in fade-in duration-150">
          <button
            type="button"
            className="absolute inset-0 cursor-default"
            aria-label="Close"
            onClick={() => onLivePanelToggle(false)}
          />
          <div className="relative z-10 w-full max-w-2xl rounded-2xl border bg-background shadow-2xl overflow-hidden animate-in zoom-in-95 duration-150">
            <LiveStreamPanel
              slug={channel.slug}
              channelName={channel.name}
              session={liveStream}
              isAdmin
              onClose={() => onLivePanelToggle(false)}
              onStreamStarted={onStreamStarted}
              onStreamEnded={onStreamEnded}
            />
          </div>
        </div>
      )}

      {cp.mediaViewer && (
        <MediaViewer
          items={[cp.mediaViewer]}
          onClose={() => set({ mediaViewer: null })}
        />
      )}

      <div ref={scrollRef} className="flex-1 overflow-y-auto relative" onScroll={handleScroll}>
        {loading && messages.length === 0 && (
          <div className="flex items-center justify-center h-full">
            <div className="animate-spin rounded-full size-8 border-b-2 border-primary" />
          </div>
        )}
        {hasMore && messages.length > 0 && (
          <div className="flex justify-center py-3">
            <Button variant="ghost" size="sm" onClick={onLoadMore} disabled={loading}>
              {loading ? '...' : 'Загрузить ранее'}
            </Button>
          </div>
        )}
        {!loading && messages.length === 0 && (
          <div className="flex flex-col items-center justify-center h-full text-center px-4">
            <Hash className="size-12 mx-auto mb-4 opacity-20" />
            <p className="text-sm text-muted-foreground">Нет сообщений</p>
          </div>
        )}
        <div className="py-2">
          {groups.map(g => (
            <div key={g.date}>
              <div className="flex justify-center my-3">
                <span className="text-[11px] text-muted-foreground bg-muted px-3 py-1 rounded-full">{g.date}</span>
              </div>
              {g.messages.map(m => (
                <AdminMsgBubble key={m.id} msg={m} bannedIds={bannedIds}
                  onReaction={onReaction}
                  onReply={(msg) => { set({ replyTo: msg }); taRef.current?.focus() }}
                  onDelete={onDelete} onTranscribe={onTranscribe}
                  onTranslate={onTranslate} onEdit={onEdit} onBanRequest={onBanRequest}
                  onMediaOpen={media => set({ mediaViewer: media })}
                />
              ))}
            </div>
          ))}
        </div>
        <div ref={endRef} />
      </div>

      {showScrollDown && (
        <div className="absolute bottom-24 right-6 z-10">
          <Button size="icon" variant="secondary" className="rounded-full shadow-lg" onClick={scrollToBottom}>
            <ChevronDown className="size-5" />
          </Button>
        </div>
      )}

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
              <Paperclip className="size-5" />
            </button>
          )}
        </div>
      )}

      {pendingVacancy && (
        <div className="flex items-center gap-2 px-4 py-2 border-t bg-muted/30">
          <Briefcase className="size-4 text-primary shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-primary truncate">{pendingVacancy.title}</p>
            <p className="text-xs text-muted-foreground truncate">{pendingVacancy.company}</p>
          </div>
          <button type="button" onClick={() => set({ pendingVacancy: null })} className="p-1 hover:bg-muted rounded shrink-0">
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {replyTo && (
        <div className="flex items-center gap-2 px-4 py-2 border-t bg-muted/30">
          <Reply className="size-4 text-primary shrink-0" />
          <div className="flex-1 min-w-0">
            <p className="text-xs font-medium text-primary">{replyTo.sender_name}</p>
            <p className="text-xs text-muted-foreground truncate">{replyTo.text || '[файл]'}</p>
          </div>
          <button type="button" onClick={() => set({ replyTo: null })} className="p-1 hover:bg-muted rounded">
            <X className="size-3.5" />
          </button>
        </div>
      )}

      {showVacancyPicker && (
        <VacancyPickerModal
          onSelect={t => { const v = decodeVacancyCard(t); if (v) set({ pendingVacancy: v, showVacancyPicker: false }); else set({ showVacancyPicker: false }) }}
          onClose={() => set({ showVacancyPicker: false })}
        />
      )}

      <div className="px-4 py-2 border-t relative">
        {recordingMode === 'video' && (
          <VideoNoteRecorder
            onSend={(blob, dur, thumb) => {
              onVideoNoteSend(blob, dur, thumb, replyTo?.id)
              set({ recordingMode: 'none', replyTo: null })
            }}
            onCancel={() => set({ recordingMode: 'none' })}
          />
        )}

        {recordingMode === 'voice' && (
          <VoiceRecorder
            onSend={(blob, dur, waveform) => {
              onVoiceSend(blob, dur, waveform, replyTo?.id)
              set({ recordingMode: 'none', replyTo: null })
            }}
            onCancel={() => set({ recordingMode: 'none' })}
          />
        )}

        {recordingMode === 'none' && (
          <>
            {showPicker && (
              <div className="absolute bottom-full right-0 z-50 mb-2">
                <Picker data={emojiData} i18n={emojiI18nRu}
                  onEmojiSelect={(e: any) => {
                    const el = taRef.current
                    const pos = el ? el.selectionStart ?? text.length : text.length
                    const newText = text.slice(0, pos) + e.native + text.slice(pos)
                    set({ text: newText, showPicker: false })
                    setTimeout(autoResize, 0)
                  }}
                  theme="auto" locale="ru" previewPosition="none" skinTonePosition="none"
                  maxFrequentRows={1} perLine={8}
                />
              </div>
            )}
            {showPollCreate && (
              <PollCreateModal
                ru
                onSubmit={(poll) => {
                  onSend(encodePoll(poll), replyTo?.id)
                  set({ replyTo: null, showPollCreate: false })
                }}
                onClose={() => set({ showPollCreate: false })}
              />
            )}
            {showLocationPicker && (
              <LocationPickerModal
                ru
                onSend={handleSendLocation}
                onClose={() => set({ showLocationPicker: false })}
              />
            )}
            <input aria-label="Выбор файла" ref={fileInputRef} type="file" className="hidden" multiple accept={ALLOWED_ACCEPT}
              onChange={e => {
                const files = Array.from(e.target.files || [])
                const valid = files.filter(f => ALLOWED_MIME.has(f.type))
                const rejected = files.length - valid.length
                if (rejected > 0) toast.error(`${rejected} файл(ов) не поддерживается`)
                if (valid.length > 0) setPendingFiles(prev => {
                  const combined = [...prev, ...valid]
                  if (combined.length > 10) { toast.error('Максимум 10 файлов'); return combined.slice(0, 10) }
                  return combined
                })
                e.target.value = ''
              }}
            />
            <input aria-label="Выбор файла" ref={photoInputRef} type="file" className="hidden" multiple accept="image/*,video/*"
              onChange={e => {
                const files = Array.from(e.target.files || [])
                if (files.length > 0) setPendingFiles(prev => {
                  const combined = [...prev, ...files]
                  if (combined.length > 10) { toast.error('Максимум 10 файлов'); return combined.slice(0, 10) }
                  return combined
                })
                e.target.value = ''
              }}
            />
            <div className="flex items-center gap-1">
              <div className="relative">
                <Button variant="ghost" size="icon" className="shrink-0 size-[38px] [&_svg]:!size-5"
                  onClick={() => set({ showPlusMenu: !showPlusMenu })}>
                  <Plus className={cn("size-5 text-muted-foreground transition-transform", showPlusMenu && "rotate-45")} />
                </Button>
                {showPlusMenu && (
                  <div className="absolute bottom-full left-0 mb-2 w-52 bg-popover border rounded-xl shadow-lg z-50 overflow-hidden">
                    <button type="button" className="flex items-center gap-3 w-full px-4 py-2.5 text-sm hover:bg-muted transition-colors"
                      onClick={() => { set({ showPlusMenu: false }); photoInputRef.current?.click() }}>
                      <Camera className="size-4 text-blue-500" /> Фото и видео
                    </button>
                    <button type="button" className="flex items-center gap-3 w-full px-4 py-2.5 text-sm hover:bg-muted transition-colors"
                      onClick={() => { set({ showPlusMenu: false }); fileInputRef.current?.click() }}>
                      <File className="size-4 text-green-500" /> Файл
                    </button>
                    <button type="button" className="flex items-center gap-3 w-full px-4 py-2.5 text-sm hover:bg-muted transition-colors"
                      onClick={() => { set({ showPlusMenu: false, showPollCreate: true }) }}>
                      <BarChart3 className="size-4 text-violet-500" /> Опрос
                    </button>
                    <button type="button" className="flex items-center gap-3 w-full px-4 py-2.5 text-sm hover:bg-muted transition-colors"
                      onClick={() => { set({ showPlusMenu: false, showVacancyPicker: true }) }}>
                      <Briefcase className="size-4 text-orange-500" /> Вакансия
                    </button>
                    <button type="button" className="flex items-center gap-3 w-full px-4 py-2.5 text-sm hover:bg-muted transition-colors"
                      onClick={() => { set({ showPlusMenu: false, showLocationPicker: true }) }}>
                      <MapPin className="size-4 text-red-500" /> Местоположение
                    </button>
                  </div>
                )}
              </div>
              <div className="flex-1 relative">
                <textarea aria-label="Написать от имени «Траектории»..."
                  ref={taRef} value={text}
                  onChange={e => { set({ text: e.target.value }); setTimeout(autoResize, 0) }}
                  onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend() } }}
                  placeholder="Написать от имени «Траектории»..."
                  rows={1}
                  className="w-full resize-none bg-muted rounded-xl pl-4 pr-10 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 overflow-y-auto"
                  style={{ minHeight: '38px' }}
                />
                <button type="button" onClick={() => set({ showPicker: !showPicker })}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                  <Smile className="size-5" />
                </button>
              </div>
              {text.trim() || pendingVacancy || pendingFiles.length > 0 ? (
                <Button size="icon" className="shrink-0 size-[38px] rounded-xl" onClick={handleSend}>
                  <Send className="size-4" />
                </Button>
              ) : (
                <Button variant="ghost" size="icon" className="shrink-0 size-[38px]"
                  title={cp.mediaMode === 'mic' ? 'Голосовое (2x — видеокружок)' : 'Видеокружок (2x — голосовое)'}
                  onClick={handleMediaClick}>
                  {cp.mediaMode === 'mic' ? <Mic className="size-5 text-muted-foreground" /> : <Video className="size-5 text-muted-foreground" />}
                </Button>
              )}
            </div>
          </>
        )}
      </div>
    </div>
  )
}

// ---------- Main ----------

export default function AdminChannels() {
  const { resetChannel } = useWsNotifStore()

  const [st, setSt] = useState({
    channels: [] as ChannelInfo[], activeSlug: null as string | null,
    messages: [] as ChannelMessageData[], loading: false, hasMore: true, channelsLoading: true,
    bannedIds: new Set<string>(),
    banTarget: null as ChannelMessageData | null,
    liveStream: null as LiveStreamSession | null,
    showLivePanel: false,
  })

  const set = (p: Partial<typeof st>) => setSt(s => ({ ...s, ...p }))
  const setMessages = (fn: (prev: ChannelMessageData[]) => ChannelMessageData[]) =>
    setSt(s => ({ ...s, messages: fn(s.messages) }))

  const activeChannel = st.channels.find(c => c.slug === st.activeSlug)

  // Load channels
  // react-doctor-disable-next-line react-doctor/no-cascading-set-state
  useEffect(() => {
    api.getChannels().then(chs => {
      const first = chs[0]?.slug ?? null
      setSt(s => ({ ...s, channels: chs, channelsLoading: false, activeSlug: s.activeSlug ?? first }))
    }).catch(() => set({ channelsLoading: false }))
  }, [])

  // Load messages when channel changes
  // react-doctor-disable-next-line react-doctor/no-cascading-set-state
  useEffect(() => {
    if (!st.activeSlug) return
    setSt(s => ({ ...s, messages: [], hasMore: true, loading: true }))
    setActiveChannel(st.activeSlug)
    resetChannel(st.activeSlug)
    api.getChannelMessages(st.activeSlug).then(msgs => {
      setSt(s => ({ ...s, messages: msgs, hasMore: msgs.length >= 50, loading: false }))
    }).catch(() => set({ loading: false }))
    return () => setActiveChannel(null)
  }, [st.activeSlug])

  // Load bans when channel changes
  useEffect(() => {
    if (!activeChannel) return
    adminApi.getChannelBans(activeChannel.id).then(bans => {
      set({ bannedIds: new Set(bans.map((b: any) => b.user_id)) })
    }).catch(() => {})
  }, [activeChannel?.id])

  // Load live stream status when channel changes
  useEffect(() => {
    if (!st.activeSlug) return
    api.getLiveStreamStatus(st.activeSlug).then(r => {
      if (r.active && r.session) set({ liveStream: r.session })
      else set({ liveStream: null, showLivePanel: false })
    }).catch(() => {})
  }, [st.activeSlug])

  // WebSocket handler
  useWs(useCallback((data: WsMessage) => {
    if (data.type === 'new_channel_message' && data.channel_slug) {
      const msg = (data as any).message; if (!msg) return
      setSt(s => ({
        ...s,
        channels: s.channels.map(c =>
          c.slug === data.channel_slug ? { ...c, last_message: msg.text ? formatPreview(msg.text) : '[файл]', last_message_at: msg.created_at } : c
        ),
        messages: data.channel_slug === s.activeSlug && !s.messages.some(m => m.id === msg.id)
          ? [...s.messages, msg] : s.messages,
      }))
    }
    if (data.type === 'channel_reaction' && data.message_id && data.reactions) {
      const reactions = data.reactions
      setMessages(prev => prev.map(m =>
        m.id === data.message_id ? { ...m, reactions: reactions.map((r: any) => ({ ...r, reacted: false })) } : m
      ))
    }
    if (data.type === 'channel_message_edited' && data.message_id && data.text) {
      setMessages(prev => prev.map(m => m.id === data.message_id ? { ...m, text: data.text as string } : m))
    }
    if (data.type === 'channel_message_deleted' && data.message_id) {
      setMessages(prev => prev.filter(m => m.id !== data.message_id))
    }
    if (data.type === 'broadcast_live_started' && data.channel_slug === st.activeSlug) {
      const session = (data as any).session
      if (session) set({ liveStream: session })
    }
    if (data.type === 'broadcast_live_ended' && data.channel_slug === st.activeSlug) {
      set({ liveStream: null, showLivePanel: false })
    }
  }, [st.activeSlug]))

  const handleLoadMore = async () => {
    if (!st.activeSlug || st.loading || !st.hasMore || st.messages.length === 0) return
    set({ loading: true })
    try {
      const older = await api.getChannelMessages(st.activeSlug, st.messages[0].id)
      if (older.length < 50) set({ hasMore: false })
      setMessages(prev => [...older, ...prev])
    } catch { /* ignore */ }
    set({ loading: false })
  }

  const optimisticIdRef = useRef(-1)

  const handleSend = async (text: string, replyToId?: number) => {
    if (!st.activeSlug || !activeChannel) return
    const tempId = optimisticIdRef.current--
    const optimistic: ChannelMessageData = {
      id: tempId, channel_id: activeChannel.id,
      sender_id: 'trajectory-official', sender_name: 'Траектория', sender_avatar: null,
      text, message_type: 'text',
      file_url: null, file_name: null, file_size: null, file_content_type: null,
      duration: null, waveform_data: null, thumbnail_url: null,
      reply_to_id: replyToId || null, reply_preview: null,
      reactions: [], is_mine: true, created_at: new Date().toISOString(),
      transcription: null,
    }
    setMessages(prev => [...prev, optimistic])
    try {
      const msg = await adminApi.sendChannelMessage(activeChannel.id, text) as unknown as ChannelMessageData
      setMessages(prev => {
        const updated = prev.map(m => m.id === tempId ? msg : m)
        const seen = new Set<number>()
        return updated.filter(m => { if (seen.has(m.id)) return false; seen.add(m.id); return true })
      })
    } catch (err: unknown) {
      setMessages(prev => prev.filter(m => m.id !== tempId))
      toast.error(err instanceof Error ? err.message : 'Не удалось отправить')
    }
  }

  const handleFileUpload = async (file: File, replyToId?: number) => {
    if (!st.activeSlug) return
    try {
      const msg = await api.uploadChannelFile(st.activeSlug, file, undefined, replyToId)
      setMessages(prev => prev.some(m => m.id === msg.id) ? prev : [...prev, msg])
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Не удалось загрузить файл')
    }
  }

  const handleReaction = async (msgId: number, emoji: string, reacted: boolean) => {
    try {
      if (reacted) await api.removeChannelReaction(msgId, emoji)
      else await api.addChannelReaction(msgId, emoji)
      setMessages(prev => prev.map(m => {
        if (m.id !== msgId) return m
        let reactions = [...m.reactions]
        if (reacted) {
          reactions = reactions.flatMap(r => {
            const next = r.emoji === emoji ? { ...r, count: r.count - 1, reacted: false } : r
            return next.count > 0 ? [next] : []
          })
        } else {
          const ex = reactions.find(r => r.emoji === emoji)
          if (ex) reactions = reactions.map(r => r.emoji === emoji ? { ...r, count: r.count + 1, reacted: true } : r)
          else reactions.push({ emoji, count: 1, reacted: true })
        }
        return { ...m, reactions }
      }))
    } catch { /* ignore */ }
  }

  const handleDelete = async (msgId: number) => {
    try {
      await api.deleteChannelMessage(msgId)
      setMessages(prev => prev.filter(m => m.id !== msgId))
    } catch { toast.error('Не удалось удалить') }
  }

  const handleTranscribe = async (msgId: number) => {
    setMessages(prev => prev.map(m => m.id === msgId ? { ...m, _isTranscribing: true } : m))
    try {
      const t = await api.transcribeMessage(msgId)
      setMessages(prev => prev.map(m => m.id === msgId ? { ...m, transcription: t, _isTranscribing: false } : m))
    } catch {
      setMessages(prev => prev.map(m => m.id === msgId ? { ...m, _isTranscribing: false } : m))
    }
  }

  const handleTranslate = async (msgId: number) => {
    const msg = st.messages.find(m => m.id === msgId); if (!msg) return
    if (msg._translated) { setMessages(prev => prev.map(m => m.id === msgId ? { ...m, _translated: false } : m)); return }
    if (msg._translatedText) { setMessages(prev => prev.map(m => m.id === msgId ? { ...m, _translated: true } : m)); return }
    setMessages(prev => prev.map(m => m.id === msgId ? { ...m, _isTranslating: true } : m))
    try {
      const res = await api.translateMessage(msgId, 'ru')
      setMessages(prev => prev.map(m => m.id === msgId ? { ...m, _translated: true, _translatedText: res.translated_text, _isTranslating: false } : m))
    } catch {
      setMessages(prev => prev.map(m => m.id === msgId ? { ...m, _isTranslating: false } : m))
    }
  }

  const handleEdit = async (msgId: number, newText: string) => {
    try {
      await api.editChannelMessage(msgId, newText)
      setMessages(prev => prev.map(m => m.id === msgId ? { ...m, text: newText } : m))
    } catch { toast.error('Не удалось изменить') }
  }

  const handleBan = async (reason: string) => {
    const msg = st.banTarget; if (!msg || !activeChannel) return
    try {
      await adminApi.banUserFromChannel(activeChannel.id, msg.sender_id, reason || undefined)
      toast.success(`${msg.sender_name} заблокирован в ${activeChannel.name}`)
      setSt(s => ({ ...s, bannedIds: new Set([...s.bannedIds, msg.sender_id]), banTarget: null }))
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : 'Ошибка')
    }
  }

  const handleVoiceSend = async (blob: Blob, duration: number, waveform: number[], replyToId?: number) => {
    if (!st.activeSlug) return
    try {
      const msg = await api.uploadVoiceMessage(st.activeSlug, blob, duration, waveform, replyToId)
      setMessages(prev => prev.some(m => m.id === msg.id) ? prev : [...prev, msg])
    } catch { toast.error('Не удалось отправить голосовое') }
  }

  const handleVideoNoteSend = async (blob: Blob, duration: number, thumbnail: string, replyToId?: number) => {
    if (!st.activeSlug) return
    try {
      const msg = await api.uploadVideoNote(st.activeSlug, blob, duration, thumbnail, replyToId)
      setMessages(prev => prev.some(m => m.id === msg.id) ? prev : [...prev, msg])
    } catch { toast.error('Не удалось отправить видеокружок') }
  }

  if (st.channelsLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <div className="animate-spin rounded-full size-8 border-b-2 border-primary" />
      </div>
    )
  }

  return (
    <div className="flex h-full bg-card overflow-hidden -m-4 md:-m-6">
      {st.banTarget && (
        <BanDialog senderName={st.banTarget.sender_name}
          onConfirm={handleBan}
          onCancel={() => set({ banTarget: null })}
        />
      )}

      <div className={cn("w-full md:w-80 md:border-r shrink-0 md:block", st.activeSlug ? "hidden md:block" : "block")}>
        <AdminChannelList channels={st.channels} activeSlug={st.activeSlug}
          onSelect={slug => set({ activeSlug: slug })}
        />
      </div>

      <div className={cn("flex-1 flex flex-col relative min-w-0", !st.activeSlug ? "hidden md:flex md:items-center md:justify-center" : "flex")}>
        {activeChannel ? (
          <AdminChatArea
            channel={activeChannel} messages={st.messages} loading={st.loading}
            hasMore={st.hasMore} bannedIds={st.bannedIds}
            onLoadMore={handleLoadMore} onSend={handleSend} onFileUpload={handleFileUpload}
            onReaction={handleReaction} onDelete={handleDelete}
            onTranscribe={handleTranscribe} onTranslate={handleTranslate}
            onEdit={handleEdit}
            onBanRequest={msg => set({ banTarget: msg })}
            onVoiceSend={handleVoiceSend}
            onVideoNoteSend={handleVideoNoteSend}
            onBack={() => set({ activeSlug: null })}
            liveStream={st.liveStream}
            showLivePanel={st.showLivePanel}
            onLivePanelToggle={async show => {
              if (show && activeChannel) {
                try {
                  const r = await api.getLiveStreamStatus(activeChannel.slug)
                  set({ liveStream: r.active && r.session ? r.session : null, showLivePanel: true })
                } catch { set({ showLivePanel: true }) }
              } else {
                set({ showLivePanel: show })
              }
            }}
            onStreamStarted={session => set({ liveStream: session })}
            onStreamEnded={() => set({ liveStream: null, showLivePanel: false })}
          />
        ) : (
          <div className="flex items-center justify-center h-full text-muted-foreground">
            <div className="text-center">
              <Hash className="size-12 mx-auto mb-4 opacity-20" />
              <p>Выберите канал</p>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
