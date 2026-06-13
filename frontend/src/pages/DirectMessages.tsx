import React, { useState, useEffect, useRef, useCallback, useMemo } from 'react'
import { createPortal } from 'react-dom'
import { useParams, useNavigate, useSearchParams } from 'react-router-dom'
import { GroupedVirtuoso } from 'react-virtuoso'
import { api, DMConversation, DMMessage, DMSearchUser, DMUserPublic } from '@/src/lib/api'
import { useAppStore } from '@/src/lib/store'
import { ProLockedView } from '@/src/components/ProGate'
import { isProUser } from '@/src/components/ProGate.utils'
import { useWs, useWsNotifStore, setActiveDMUser, WsMessage } from '@/src/lib/useWebSocket'
import { useChatCache } from '@/src/lib/chatCache'
import { deleteDMMessage, deleteDMConversation } from '@/src/lib/chatDbSync'
import { Avatar, AvatarFallback, AvatarImage } from '@/src/components/ui/avatar'
import { Button } from '@/src/components/ui/button'
import { Badge } from '@/src/components/ui/badge'
import { DoubleCheckIcon } from '@/src/components/ui/DoubleCheckIcon'
import { cn } from '@/src/lib/utils'
import { toast } from 'sonner'
import {
  Send, X, Reply, Trash2, Copy, Languages, Loader2, Smile,
  Search, MessageCircle, ArrowLeft, Mic, Video, SmilePlus, Plus,
  FileText, Download, Scale,
  Camera, File, BarChart3, Briefcase, MapPin, ChevronDown,
  MoreVertical, Info, BellOff, Bell, Ban,
  User as UserIcon, GraduationCap, Github, Linkedin,
} from 'lucide-react'
import { getOnboardingLabels } from '@/src/lib/onboardingLabels'
import {
  DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator,
} from '@/src/components/ui/dropdown-menu'
import { NeuroLawyerChat } from '@/src/components/channels/NeuroLawyerChat'
import Picker from '@emoji-mart/react'
import emojiData from '@emoji-mart/data'
import emojiI18nRu from '@emoji-mart/data/i18n/ru.json'
import { VoiceRecorder } from '@/src/components/channels/VoiceRecorder'
import { VoiceMessageBubble } from '@/src/components/channels/VoiceMessageBubble'
import { VideoNoteRecorder } from '@/src/components/channels/VideoNoteRecorder'
import { VideoNoteBubble } from '@/src/components/channels/VideoNoteBubble'
import PollCard from '@/src/components/channels/PollCard'
import { decodePoll, encodePoll } from '@/src/components/channels/PollCard.codec'
import LocationCard from '@/src/components/channels/LocationCard'
import { decodeLocation, encodeLocation } from '@/src/components/channels/LocationCard.codec'
import PollCreateModal from '@/src/components/channels/PollCreateModal'
import LocationPickerModal from '@/src/components/channels/LocationPickerModal'
import MediaViewer from '@/src/components/channels/MediaViewer'
import VacancyPickerModal from '@/src/components/channels/VacancyPickerModal'
import VacancyCard from '@/src/components/channels/VacancyCard'
import { decodeVacancyCard, encodeVacancyCard, type VacancyCardData } from '@/src/components/channels/VacancyCard.codec'

const QUICK_REACTIONS = ['👍', '❤️', '😂', '😮', '😢', '🔥']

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

const T = {
  ru: {
    messages: 'Сообщения',
    directMessages: 'Личные сообщения',
    noMessages: 'Нет сообщений',
    newMessage: 'Новое сообщение',
    search: 'Поиск...',
    today: 'Сегодня',
    yesterday: 'Вчера',
    online: 'Онлайн',
    offline: 'Не в сети',
    writePlaceholder: 'Сообщение...',
    reply: 'Ответить',
    delete: 'Удалить',
    copyText: 'Копировать текст',
    translate: 'Перевести',
    showOriginal: 'Показать оригинал',
    translating: 'Перевод...',
    translated: 'переведено',
    noConversations: 'Нет диалогов',
    selectConversation: 'Выберите собеседника',
    deleteChatTitle: 'Удалить выбранный чат?',
    deleteForBoth: (name: string) => `Удалить у меня и у ${name}`,
    cancel: 'Отмена',
    deleteBtn: 'Удалить',
    searchUsers: 'Поиск пользователей...',
    noUsersFound: 'Никого не найдено',
    chatDeleted: 'Чат удалён',
    deleteFailed: 'Ошибка удаления',
    failedToDelete: 'Не удалось удалить',
    media: '[медиа]',
    voiceTitle: 'Голосовое (2x клик — видео)',
    videoTitle: 'Видео (2x клик — голосовое)',
    you: 'Вы',
    loading: 'Загрузка...',
    send: 'Отправить',
    noMessagesConv: 'Нет сообщений',
    info: 'Информация',
    mute: 'Без уведомления',
    unmute: 'Включить уведомления',
    block: 'Заблокировать',
    unblock: 'Разблокировать',
    deleteChat: 'Удалить чат',
    blockTitle: (name: string) => `Заблокировать ${name}?`,
    blockHint: 'Пользователь не сможет писать вам и видеть ваш профиль.',
    blockBtn: 'Заблокировать',
    blockedByMeBanner: 'Вы заблокировали пользователя',
    blockedByThemBanner: 'Вы не можете писать этому пользователю',
    profileTitle: 'Информация',
    profileUnavailable: 'Профиль недоступен',
    roleStudent: 'Студент',
    roleEmployer: 'Работодатель',
    roleAdmin: 'Администратор',
    muteOn: 'Уведомления отключены',
    muteOff: 'Уведомления включены',
    blockOn: 'Пользователь заблокирован',
    blockOff: 'Пользователь разблокирован',
    chatMenu: 'Меню чата',
  },
  en: {
    messages: 'Messages',
    directMessages: 'Direct messages',
    noMessages: 'No messages yet',
    newMessage: 'New message',
    search: 'Search...',
    today: 'Today',
    yesterday: 'Yesterday',
    online: 'Online',
    offline: 'Offline',
    writePlaceholder: 'Message...',
    reply: 'Reply',
    delete: 'Delete',
    copyText: 'Copy text',
    translate: 'Translate',
    showOriginal: 'Show original',
    translating: 'Translating...',
    translated: 'translated',
    noConversations: 'No conversations',
    selectConversation: 'Select a conversation',
    deleteChatTitle: 'Delete this chat?',
    deleteForBoth: (name: string) => `Also delete for ${name}`,
    cancel: 'Cancel',
    deleteBtn: 'Delete',
    searchUsers: 'Search users...',
    noUsersFound: 'No users found',
    chatDeleted: 'Chat deleted',
    deleteFailed: 'Delete failed',
    failedToDelete: 'Failed to delete',
    media: '[media]',
    voiceTitle: 'Voice (dbl-click — video)',
    videoTitle: 'Video (dbl-click — voice)',
    you: 'You',
    loading: 'Loading...',
    send: 'Send',
    noMessagesConv: 'No messages',
    info: 'Information',
    mute: 'Mute',
    unmute: 'Unmute',
    block: 'Block',
    unblock: 'Unblock',
    deleteChat: 'Delete chat',
    blockTitle: (name: string) => `Block ${name}?`,
    blockHint: 'They will not be able to message you or see your profile.',
    blockBtn: 'Block',
    blockedByMeBanner: 'You have blocked this user',
    blockedByThemBanner: 'You cannot message this user',
    profileTitle: 'Information',
    profileUnavailable: 'Profile unavailable',
    roleStudent: 'Student',
    roleEmployer: 'Employer',
    roleAdmin: 'Administrator',
    muteOn: 'Notifications muted',
    muteOff: 'Notifications enabled',
    blockOn: 'User blocked',
    blockOff: 'User unblocked',
    chatMenu: 'Chat menu',
  },
}

function formatTime(dateStr: string | null, lang: string) {
  if (!dateStr) return ''
  const d = new Date(dateStr)
  return d.toLocaleTimeString(lang === 'ru' ? 'ru' : 'en', { hour: '2-digit', minute: '2-digit' })
}

function formatDate(dateStr: string | null, lang: string) {
  if (!dateStr) return ''
  const t = T[lang as keyof typeof T] ?? T.en
  const d = new Date(dateStr)
  const today = new Date()
  if (d.toDateString() === today.toDateString()) return t.today
  const yesterday = new Date(today)
  yesterday.setDate(yesterday.getDate() - 1)
  if (d.toDateString() === yesterday.toDateString()) return t.yesterday
  return d.toLocaleDateString(lang === 'ru' ? 'ru' : 'en', { day: 'numeric', month: 'long' })
}

function isVideoFile(ct: string | null) {
  return ct?.startsWith('video/') ?? false
}

function isImageFile(ct: string | null) {
  return ct ? ct.startsWith('image/') : false
}

function formatFileSize(bytes: number | null) {
  if (!bytes) return ''
  if (bytes < 1024) return bytes + ' B'
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / 1024 / 1024).toFixed(1) + ' MB'
}

function formatPreview(text: string | null | undefined, ru = true): string {
  if (!text) return ''
  if (text.startsWith('__VACANCY__')) return ru ? '💼 Вакансия' : '💼 Vacancy'
  if (text.startsWith('__POLL__')) return ru ? '📊 Опрос' : '📊 Poll'
  if (text.startsWith('__LOCATION__')) return ru ? '📍 Местоположение' : '📍 Location'
  return text
}

// Conversation-list preview for a message, mirroring the backend's _dm_last_text
// so optimistic WS updates match what a page reload shows (e.g. "[аудио]").
function dmPreview(msg: { text: string | null; message_type?: string | null }): string {
  if (msg.text) return msg.text
  if (msg.message_type === 'voice') return '[аудио]'
  if (msg.message_type === 'video_note') return '[видео]'
  return '[файл]'
}

// ---------- Swipeable Conversation Row ----------
function SwipeableConvRow({
  conv, isActive, unread, onSelect, onDelete, language,
}: {
  conv: DMConversation
  isActive: boolean
  unread: number
  onSelect: () => void
  onDelete: () => void
  language: string
}) {
  const [offsetX, setOffsetX] = useState(0)
  const [swiping, setSwiping] = useState(false)
  const startX = useRef(0)
  const startY = useRef(0)
  const isHorizontal = useRef<boolean | null>(null)
  const rowRef = useRef<HTMLDivElement>(null)

  const initials = conv.user_name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
  const DELETE_THRESHOLD = 80

  const handleTouchStart = (e: React.TouchEvent) => {
    startX.current = e.touches[0].clientX
    startY.current = e.touches[0].clientY
    isHorizontal.current = null
    setSwiping(true)
  }
  const handleTouchMove = (e: React.TouchEvent) => {
    if (!swiping) return
    const dx = e.touches[0].clientX - startX.current
    const dy = e.touches[0].clientY - startY.current
    if (isHorizontal.current === null) {
      if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
        isHorizontal.current = Math.abs(dx) > Math.abs(dy)
      }
      return
    }
    if (!isHorizontal.current) return
    const clamped = Math.min(0, Math.max(-120, dx))
    setOffsetX(clamped)
  }
  const handleTouchEnd = () => {
    setSwiping(false)
    if (offsetX < -DELETE_THRESHOLD) {
      setOffsetX(-120)
    } else {
      setOffsetX(0)
    }
  }

  // Click outside to close swipe
  useEffect(() => {
    if (offsetX === 0) return
    const handler = (e: TouchEvent | MouseEvent) => {
      if (rowRef.current && !rowRef.current.contains(e.target as Node)) {
        setOffsetX(0)
      }
    }
    document.addEventListener('touchstart', handler, { passive: true })
    document.addEventListener('mousedown', handler)
    return () => {
      document.removeEventListener('touchstart', handler)
      document.removeEventListener('mousedown', handler)
    }
  }, [offsetX])

  return (
    <div ref={rowRef} className="relative overflow-hidden">
      {/* Delete background */}
      <div className="absolute inset-y-0 right-0 flex items-center bg-red-600 transition-all"
        style={{ width: Math.abs(offsetX) || 0 }}
      >
        <button type="button"
          onClick={(e) => { e.stopPropagation(); onDelete() }}
          className="flex items-center justify-center size-full text-white"
        >
          <Trash2 className="size-5" />
        </button>
      </div>

      {/* Conversation row */}
      <button
        type="button"
        className={cn(
          "relative w-full flex items-center gap-3 px-4 py-3 text-left transition-colors hover:bg-accent/50 bg-card cursor-pointer",
          isActive && "bg-accent"
        )}
        style={{
          transform: `translateX(${offsetX}px)`,
          transition: swiping ? 'none' : 'transform 0.2s ease-out',
        }}
        onClick={() => { if (offsetX === 0) onSelect() }}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onContextMenu={(e) => {
          e.preventDefault()
          onDelete()
        }}
      >
        <Avatar className="size-10 shrink-0">
          {conv.user_avatar && <AvatarImage src={conv.user_avatar} />}
          <AvatarFallback className="text-xs">{initials}</AvatarFallback>
        </Avatar>
        <div className="flex-1 min-w-0">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-1.5 min-w-0">
              <span className="font-medium text-sm truncate">{conv.user_name}</span>
              {conv.is_muted && <BellOff className="size-3 text-muted-foreground shrink-0" aria-label="muted" />}
            </div>
            {conv.last_message_at && (
              <span className="text-[10px] text-muted-foreground shrink-0 ml-2">
                {formatTime(conv.last_message_at, language)}
              </span>
            )}
          </div>
          <div className="flex items-center justify-between mt-0.5">
            <p className="text-xs text-muted-foreground truncate">
              {formatPreview(conv.last_message, language === 'ru') || (language === 'ru' ? 'Нет сообщений' : 'No messages')}
            </p>
            {unread > 0 && (
              <Badge className="ml-2 h-5 min-w-[20px] px-1.5 text-[10px] bg-primary">
                {unread > 99 ? '99+' : unread}
              </Badge>
            )}
          </div>
        </div>
      </button>
    </div>
  )
}

// ---------- Delete Confirmation Modal ----------
function DeleteConvModal({ userName, onConfirm, onCancel, language }: {
  userName: string; onConfirm: (forAll: boolean) => void; onCancel: () => void; language: string
}) {
  const [forAll, setForAll] = useState(false)
  return (
    <dialog open className="fixed inset-0 z-50 flex items-center justify-center">
      <button type="button" aria-label="Закрыть" className="absolute inset-0 bg-black/50" onClick={onCancel} />
      <div className="relative bg-card rounded-xl shadow-2xl w-full max-w-sm mx-4 p-5 dark:border dark:border-white/10">
        <h3 className="font-semibold text-base text-center mb-4">
          {language === 'ru' ? 'Удалить выбранный чат?' : 'Delete this chat?'}
        </h3>
        <label className="flex items-center gap-2.5 mb-5 cursor-pointer select-none justify-center">
          <input
            type="checkbox"
            checked={forAll}
            onChange={() => setForAll(!forAll)}
            aria-label={language === 'ru' ? `Удалить у меня и у ${userName}` : `Also delete for ${userName}`}
            className="sr-only"
          />
          <span
            aria-hidden="true"
            className={cn(
              "size-5 rounded-full border-2 flex items-center justify-center transition-colors shrink-0",
              forAll ? "bg-red-500 border-red-500" : "border-muted-foreground/40"
            )}
          >
            {forAll && (
              <svg viewBox="0 0 12 12" className="size-3 text-white" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <polyline points="2 6 5 9 10 3" />
              </svg>
            )}
          </span>
          <span className="text-sm">
            {language === 'ru' ? `Удалить у меня и у ${userName}` : `Also delete for ${userName}`}
          </span>
        </label>
        <div className="flex gap-3">
          <Button variant="outline" className="flex-1" onClick={onCancel}>
            {language === 'ru' ? 'Отмена' : 'Cancel'}
          </Button>
          <Button className="flex-1 bg-red-500 hover:bg-red-600 text-white dark:bg-yellow-500 dark:hover:bg-yellow-600 dark:text-black" onClick={() => onConfirm(forAll)}>
            {language === 'ru' ? 'Удалить' : 'Delete'}
          </Button>
        </div>
      </div>
    </dialog>
  )
}

// ---------- Block Confirmation Modal ----------
function BlockConfirmModal({ userName, onConfirm, onCancel, language }: {
  userName: string; onConfirm: () => void; onCancel: () => void; language: string
}) {
  const t = T[language as keyof typeof T] ?? T.en
  return (
    <dialog open className="fixed inset-0 z-50 flex items-center justify-center">
      <button type="button" aria-label="Закрыть" className="absolute inset-0 bg-black/50" onClick={onCancel} />
      <div className="relative bg-card rounded-xl shadow-2xl w-full max-w-sm mx-4 p-5 dark:border dark:border-white/10">
        <h3 className="font-semibold text-base text-center mb-2">{t.blockTitle(userName)}</h3>
        <p className="text-xs text-muted-foreground text-center mb-5">{t.blockHint}</p>
        <div className="flex gap-3">
          <Button variant="outline" className="flex-1" onClick={onCancel}>{t.cancel}</Button>
          <Button className="flex-1 bg-red-500 hover:bg-red-600 text-white dark:bg-yellow-500 dark:hover:bg-yellow-600 dark:text-black" onClick={onConfirm}>{t.blockBtn}</Button>
        </div>
      </div>
    </dialog>
  )
}

// ---------- User Info Modal (Telegram-style) ----------
function UserInfoModal({ userId, fallbackName, fallbackAvatar, onClose, language }: {
  userId: string; fallbackName: string; fallbackAvatar: string | null; onClose: () => void; language: string
}) {
  const t = T[language as keyof typeof T] ?? T.en
  const labels = getOnboardingLabels(language)
  const [data, setData] = useState<DMUserPublic | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [avatarViewer, setAvatarViewer] = useState(false)
  useEffect(() => {
    api.getDMUserPublic(userId)
      .then(setData)
      .catch((e) => setError(e?.message || t.profileUnavailable))
  }, [userId, t])

  const name = data?.name || fallbackName
  const avatar = data?.avatar_url || fallbackAvatar
  const initials = name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
  const roleLabel = !data
    ? ''
    : data.role === 'employer' ? t.roleEmployer
    : data.role === 'admin' ? t.roleAdmin
    : t.roleStudent
  const tags = [
    ...(data?.onboarding?.desired_direction ? [labels[data.onboarding.desired_direction] || data.onboarding.desired_direction] : []),
    ...(data?.onboarding?.experience_level ? [labels[data.onboarding.experience_level] || data.onboarding.experience_level] : []),
  ]
  const goals = (data?.onboarding?.goals || []).map(g => labels[g] || g)
  const pains = (data?.onboarding?.pain_points || []).map(p => labels[p] || p)
  const courseLabel = data?.course
    ? (language === 'ru' ? `${data.course} курс` : `Year ${data.course}`)
    : ''

  return createPortal(
    <>
      <div className="fixed inset-0 z-[100] flex items-center justify-center p-4">
        <button type="button" aria-label="Закрыть" className="absolute inset-0 bg-black/30 backdrop-blur-sm" onClick={onClose} />
        <div className="relative bg-card rounded-2xl shadow-2xl w-full max-w-md max-h-full md:max-h-[90vh] flex flex-col overflow-hidden dark:border dark:border-white/10">
          {/* Sticky header */}
          <div className="flex justify-between items-center px-4 h-12 border-b shrink-0 bg-card/95 backdrop-blur">
            <h3 className="font-semibold text-base">{t.profileTitle}</h3>
            <Button variant="ghost" size="icon" className="size-8" onClick={onClose}><X className="size-4" /></Button>
          </div>

          {error ? (
            <p className="text-sm text-center text-muted-foreground py-12 px-6">{error}</p>
          ) : (
            <div className="overflow-y-auto flex-1">
              {/* Big avatar — click to view */}
              <button
                type="button"
                className="relative w-full aspect-square bg-muted overflow-hidden block focus:outline-none"
                onClick={() => { if (avatar) setAvatarViewer(true) }}
                aria-label={avatar ? (language === 'ru' ? 'Открыть фото' : 'View photo') : name}
                disabled={!avatar}
              >
                {avatar ? (
                  <img src={avatar} alt={name} className="size-full object-cover" />
                ) : (
                  <div className="size-full flex items-center justify-center bg-gradient-to-br from-primary/30 to-primary/10">
                    <span className="text-6xl font-bold text-primary/80">{initials}</span>
                  </div>
                )}
                {/* Name overlay */}
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-5 py-4 text-left">
                  <p className="text-white font-semibold text-xl leading-tight">{name}</p>
                  {data?.username && <p className="text-white/80 text-sm">@{data.username}</p>}
                </div>
              </button>

              {/* Info sections */}
              <div className="px-4 py-3 space-y-4">
                {(data?.job_title || data?.location || roleLabel) && (
                  <ProfileSection title={language === 'ru' ? 'О себе' : 'About'}>
                    {roleLabel && <ProfileRow icon={<UserIcon className="size-4" />} label={language === 'ru' ? 'Роль' : 'Role'} value={roleLabel} />}
                    {data?.job_title && <ProfileRow icon={<Briefcase className="size-4" />} label={language === 'ru' ? 'Должность' : 'Job title'} value={data.job_title} />}
                    {data?.location && <ProfileRow icon={<MapPin className="size-4" />} label={language === 'ru' ? 'Город' : 'Location'} value={data.location} />}
                  </ProfileSection>
                )}

                {(data?.university || data?.course) && (
                  <ProfileSection title={language === 'ru' ? 'Образование' : 'Education'}>
                    {data?.university && <ProfileRow icon={<GraduationCap className="size-4" />} label={language === 'ru' ? 'Вуз' : 'University'} value={data.university} />}
                    {courseLabel && <ProfileRow icon={<GraduationCap className="size-4" />} label={language === 'ru' ? 'Курс' : 'Year'} value={courseLabel} />}
                  </ProfileSection>
                )}

                {(data?.github || data?.linkedin) && (
                  <ProfileSection title={language === 'ru' ? 'Контакты' : 'Links'}>
                    {data?.github && <ProfileLinkRow icon={<Github className="size-4" />} label="GitHub" href={normalizeLink(data.github, 'github.com')} value={data.github} />}
                    {data?.linkedin && <ProfileLinkRow icon={<Linkedin className="size-4" />} label="LinkedIn" href={normalizeLink(data.linkedin, 'linkedin.com')} value={data.linkedin} />}
                  </ProfileSection>
                )}

                {(tags.length > 0 || goals.length > 0 || pains.length > 0) && (
                  <ProfileSection title={language === 'ru' ? 'Карьера' : 'Career'}>
                    {tags.length > 0 && (
                      <div className="flex flex-wrap gap-1.5 px-3">
                        {tags.map(tag => <Badge key={tag} variant="secondary" className="text-xs">{tag}</Badge>)}
                      </div>
                    )}
                    {goals.length > 0 && (
                      <div className="px-3 mt-2">
                        <p className="text-[11px] text-muted-foreground mb-1.5">{language === 'ru' ? 'Цели' : 'Goals'}</p>
                        <div className="flex flex-wrap gap-1.5">
                          {goals.map(g => <Badge key={g} variant="outline" className="text-xs">{g}</Badge>)}
                        </div>
                      </div>
                    )}
                    {pains.length > 0 && (
                      <div className="px-3 mt-2">
                        <p className="text-[11px] text-muted-foreground mb-1.5">{language === 'ru' ? 'Сложности' : 'Pain points'}</p>
                        <div className="flex flex-wrap gap-1.5">
                          {pains.map(p => <Badge key={p} variant="outline" className="text-xs">{p}</Badge>)}
                        </div>
                      </div>
                    )}
                  </ProfileSection>
                )}
              </div>
            </div>
          )}
        </div>
      </div>

      {avatarViewer && avatar && (
        <MediaViewer
          items={[{ url: avatar, type: 'image', name }]}
          onClose={() => setAvatarViewer(false)}
        />
      )}
    </>,
    document.body,
  )
}

function ProfileSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div>
      <p className="text-[11px] uppercase tracking-wider text-muted-foreground px-3 mb-1.5">{title}</p>
      <div className="bg-muted/40 rounded-xl py-1">{children}</div>
    </div>
  )
}

function ProfileRow({ icon, label, value }: { icon: React.ReactNode; label: string; value: string }) {
  return (
    <div className="flex items-start gap-3 px-3 py-2">
      <span className="text-muted-foreground mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium truncate">{value}</p>
        <p className="text-[11px] text-muted-foreground">{label}</p>
      </div>
    </div>
  )
}

function ProfileLinkRow({ icon, label, value, href }: { icon: React.ReactNode; label: string; value: string; href: string }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="flex items-start gap-3 px-3 py-2 hover:bg-muted/60 rounded-lg transition-colors">
      <span className="text-muted-foreground mt-0.5 shrink-0">{icon}</span>
      <div className="min-w-0 flex-1">
        <p className="text-sm font-medium truncate text-primary">{value}</p>
        <p className="text-[11px] text-muted-foreground">{label}</p>
      </div>
    </a>
  )
}

function normalizeLink(value: string, host: string): string {
  if (/^https?:\/\//i.test(value)) return value
  if (value.includes(host)) return `https://${value.replace(/^\/+/, '')}`
  return `https://${host}/${value.replace(/^\/+|^@/g, '')}`
}

// ---------- Conversation List ----------
const NEURO_LAWYER_ID = 'bot:neuro-lawyer'

function NeuroLawyerRow({ isActive, onSelect, ru }: { isActive: boolean; onSelect: () => void; ru: boolean }) {
  return (
    <button type="button"
      onClick={onSelect}
      className={cn(
        'w-full flex items-center gap-3 px-4 py-3 transition-colors text-left border-b border-violet-500/10',
        isActive ? 'bg-violet-500/10' : 'hover:bg-violet-500/5',
      )}
    >
      <div className="relative shrink-0">
        <div className="size-10 rounded-full bg-gradient-to-br from-violet-500 to-purple-600 flex items-center justify-center">
          <Scale className="size-5 text-white" />
        </div>
      </div>
      <div className="flex-1 min-w-0">
        <div className="flex items-center gap-1.5">
          <span className="text-sm font-semibold truncate">{ru ? 'Нейроюрист' : 'Neuro-Lawyer'}</span>
          <span className="text-[9px] px-1 py-0.5 rounded-full bg-violet-500/20 text-violet-600 font-medium shrink-0">AI</span>
        </div>
        <p className="text-xs text-muted-foreground truncate">
          {ru ? 'Эксперт по трудовому праву РФ' : 'Russian labor law specialist'}
        </p>
      </div>
    </button>
  )
}

function ConversationList({
  conversations, activeUserId, onSelect, onDelete,
}: {
  conversations: DMConversation[]
  activeUserId: string | null
  onSelect: (userId: string) => void
  onDelete: (conv: DMConversation) => void
}) {
  const { language } = useAppStore()
  const { unreadDMs } = useWsNotifStore()

  return (
    <div className="flex flex-col h-full">
      <div className="p-4 border-b">
        <h2 className="font-bold text-lg">{language === 'ru' ? 'Сообщения' : 'Messages'}</h2>
        <p className="text-xs text-muted-foreground mt-1">
          {language === 'ru' ? 'Личные сообщения' : 'Direct messages'}
        </p>
      </div>
      <div className="flex-1 overflow-y-auto">
        <NeuroLawyerRow
          isActive={activeUserId === NEURO_LAWYER_ID}
          onSelect={() => onSelect(NEURO_LAWYER_ID)}
          ru={language === 'ru'}
        />
        {conversations.length === 0 && (
          <div className="flex flex-col items-center justify-center py-12 text-muted-foreground px-4">
            <MessageCircle className="size-12 mb-3 opacity-30" />
            <p className="text-sm text-center">
              {language === 'ru' ? 'Нет сообщений' : 'No messages yet'}
            </p>
          </div>
        )}
        {conversations.map((conv) => (
          <SwipeableConvRow
            key={conv.user_id}
            conv={conv}
            isActive={conv.user_id === activeUserId}
            unread={unreadDMs[conv.user_id] || 0}
            onSelect={() => onSelect(conv.user_id)}
            onDelete={() => onDelete(conv)}
            language={language}
          />
        ))}
      </div>
    </div>
  )
}

// ---------- User Search Modal ----------
function UserSearchModal({ onSelect, onClose }: { onSelect: (user: DMSearchUser) => void; onClose: () => void }) {
  const { language } = useAppStore()
  const [sm, setSm] = useState({ query: '', results: [] as DMSearchUser[], searching: false })
  const { query, results, searching } = sm
  const setQuery = (query: string) => setSm(s => ({ ...s, query, searching: query.length >= 1, results: query.length < 1 ? [] : s.results }))
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => { inputRef.current?.focus() }, [])

  // react-doctor-disable-next-line react-doctor/no-cascading-set-state
  useEffect(() => {
    if (query.length < 1) return
    const t = setTimeout(() => {
      api.searchDMUsers(query).then(r => setSm(s => ({ ...s, results: r, searching: false }))).catch(() => setSm(s => ({ ...s, searching: false })))
    }, 300)
    return () => clearTimeout(t)
  }, [query])

  return (
    <dialog open className="fixed inset-0 z-50 flex items-start justify-center pt-20">
      <button type="button" aria-label="Закрыть" className="absolute inset-0 bg-black/50" onClick={onClose} />
      <div className="relative bg-card rounded-xl shadow-2xl w-full max-w-md mx-4 dark:border dark:border-white/10">
        <div className="p-4 border-b">
          <div className="flex items-center gap-2">
            <Search className="size-4 text-muted-foreground" />
            <input aria-label="Поиск пользователей..."
              ref={inputRef}
              value={query}
              onChange={e => setQuery(e.target.value)}
              placeholder={language === 'ru' ? 'Поиск пользователей...' : 'Search users...'}
              className="flex-1 bg-transparent border-none outline-none text-sm"
            />
            <Button variant="ghost" size="icon" className="size-7" onClick={onClose}>
              <X className="size-4" />
            </Button>
          </div>
        </div>
        <div className="max-h-80 overflow-y-auto">
          {searching && <p className="p-4 text-sm text-muted-foreground text-center">...</p>}
          {results.map(u => {
            const initials = u.name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
            return (
              <button type="button" key={u.id} onClick={() => onSelect(u)} className="w-full flex items-center gap-3 px-4 py-3 hover:bg-accent/50 transition-colors text-left">
                <Avatar className="size-9">
                  {u.avatar_url && <AvatarImage src={u.avatar_url} />}
                  <AvatarFallback className="text-xs">{initials}</AvatarFallback>
                </Avatar>
                <div>
                  <p className="text-sm font-medium">{u.name}</p>
                  {u.job_title && <p className="text-xs text-muted-foreground">{u.job_title}</p>}
                </div>
              </button>
            )
          })}
          {!searching && query.length > 0 && results.length === 0 && (
            <p className="p-4 text-sm text-muted-foreground text-center">
              {language === 'ru' ? 'Никого не найдено' : 'No users found'}
            </p>
          )}
        </div>
      </div>
    </dialog>
  )
}

// ---------- Context Menu ----------
function DMContextMenu({
  x, y, msg, language,
  onReply, onDelete, onCopy, onTranslate, onClose,
}: {
  x: number; y: number
  msg: DMMessage
  language: string
  onReply: () => void
  onDelete: () => void
  onCopy: () => void
  onTranslate: () => void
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

  const clampedX = Math.min(x, window.innerWidth - 200)
  const clampedY = Math.min(y, window.innerHeight - 250)
  const style = { position: 'fixed' as const, left: Math.max(8, clampedX), top: Math.max(8, clampedY), zIndex: 100 }

  return (
    <div ref={menuRef} style={style} className="bg-card border rounded-xl shadow-xl py-1.5 min-w-[180px] animate-in zoom-in-95 duration-100">
      <button type="button" onClick={() => { onReply(); onClose() }} className="w-full flex items-center gap-3 px-4 py-2 text-sm hover:bg-accent transition-colors">
        <Reply className="size-4 text-muted-foreground" />
        {language === 'ru' ? 'Ответить' : 'Reply'}
      </button>
      {(msg.text || msg.message_type === 'voice' || msg.message_type === 'video_note') && (
        <button type="button" onClick={() => { onTranslate(); onClose() }} className="w-full flex items-center gap-3 px-4 py-2 text-sm hover:bg-accent transition-colors">
          <Languages className="size-4 text-muted-foreground" />
          {msg._translated
            ? (language === 'ru' ? 'Показать оригинал' : 'Show original')
            : (language === 'ru' ? 'Перевести' : 'Translate')
          }
        </button>
      )}
      {msg.text && (
        <button type="button" onClick={() => { onCopy(); onClose() }} className="w-full flex items-center gap-3 px-4 py-2 text-sm hover:bg-accent transition-colors">
          <Copy className="size-4 text-muted-foreground" />
          {language === 'ru' ? 'Копировать текст' : 'Copy text'}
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

// ---------- DM Message Bubble ----------
const DMMessageBubble = React.memo(function DMMessageBubble({
  msg,
  onReaction,
  onReply,
  onDelete,
  onTranscribe,
  onTranslate,
  onMediaOpen,
}: {
  msg: DMMessage
  onReaction: (msgId: number, emoji: string, reacted: boolean) => void
  onReply: (msg: DMMessage) => void
  onDelete: (msgId: number) => void
  onTranscribe: (msgId: number) => void
  onTranslate: (msgId: number) => void
  onMediaOpen?: (media: { url: string; type: 'image' | 'video'; name?: string }) => void
}) {
  const { language, theme } = useAppStore()
  const [bs, setBs] = useState({
    showEmojiPicker: false, showReactions: false, hovered: false,
    showTranscription: false, ctxMenu: null as { x: number; y: number } | null,
    emojiAnchor: null as EmojiAnchor | null,
  })
  const { showEmojiPicker, showReactions, hovered, showTranscription, ctxMenu, emojiAnchor } = bs
  const setShowEmojiPicker = (v: boolean) => setBs(s => ({ ...s, showEmojiPicker: v }))
  const openEmojiPicker = (el: HTMLElement) => {
    const r = el.getBoundingClientRect()
    setBs(s => ({ ...s, showEmojiPicker: true, showReactions: false, emojiAnchor: { x: r.left, top: r.top, bottom: r.bottom } }))
  }
  const setShowReactions = (v: boolean) => setBs(s => ({ ...s, showReactions: v }))
  const setHovered = (v: boolean) => setBs(s => ({ ...s, hovered: v }))
  const setShowTranscription = (v: boolean) => setBs(s => ({ ...s, showTranscription: v }))
  const setCtxMenu = (v: { x: number; y: number } | null) => setBs(s => ({ ...s, ctxMenu: v }))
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
        window.getSelection()?.removeAllRanges()
        setCtxMenu({ x: touch.clientX, y: touch.clientY })
      }
    }, 400)
  }

  const handleTouchMove = () => {
    touchMoved.current = true
    if (longPressTimer.current) { clearTimeout(longPressTimer.current); longPressTimer.current = null }
  }

  const handleTouchEnd = () => {
    if (longPressTimer.current) { clearTimeout(longPressTimer.current); longPressTimer.current = null }
  }

  const handleCopyText = () => {
    if (msg.text) navigator.clipboard.writeText(msg.text).catch(() => {})
  }

  const handleTranslate = () => {
    if (msg._translated) {
      // Toggle back to original
      onTranslate(msg.id)
    } else {
      onTranslate(msg.id)
    }
  }

  const initials = msg.sender_name.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)
  const isVoice = msg.message_type === 'voice'
  const isVideoNote = msg.message_type === 'video_note'

  // Video notes
  if (isVideoNote) {
    return (
      <div
        id={`dm-msg-${msg.id}`}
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
          <DMContextMenu x={ctxMenu.x} y={ctxMenu.y} msg={msg} language={language}
            onReply={() => onReply(msg)} onDelete={() => onDelete(msg.id)} onCopy={handleCopyText}
            onTranslate={handleTranslate} onClose={() => setCtxMenu(null)} />
        )}
        {!msg.is_mine && (
          <Avatar className="size-8 mt-1 shrink-0">
            {msg.sender_avatar && <AvatarImage src={msg.sender_avatar} />}
            <AvatarFallback className="text-[10px]">{initials}</AvatarFallback>
          </Avatar>
        )}
        <div className={cn("relative", msg.is_mine && "items-end")}>
          <div className="relative">
            <VideoNoteBubble
              videoUrl={msg.file_url || ''} duration={msg.duration || 0} thumbnail={msg.thumbnail_url} isOwn={msg.is_mine}
              transcription={showTranscription ? msg.transcription : null}
              isTranscribing={msg._isTranscribing}
              isTranslating={msg._isTranslating}
              onTranscribe={() => {
                if (msg.transcription) { setShowTranscription(!showTranscription) }
                else { setShowTranscription(true); onTranscribe(msg.id) }
              }}
            />
            {msg._uploading && (
              <div className="absolute inset-0 flex items-center justify-center bg-black/30 rounded-full">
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
            {formatTime(msg.created_at, language)}
            {msg.is_mine && !msg._uploading && <DoubleCheckIcon className="w-3.5 h-3" />}
          </p>

          {hovered && !showReactions && (
            <div className={cn("absolute z-20", msg.is_mine ? "-left-9" : "-right-9")} style={{ top: '50%', transform: 'translateY(-50%)' }}>
              <button type="button" onClick={() => setShowReactions(true)} className="size-7 rounded-full bg-card border shadow-md flex items-center justify-center hover:bg-accent transition-colors">
                <SmilePlus className="size-4 text-muted-foreground" />
              </button>
            </div>
          )}
          {showReactions && <button type="button" aria-label="Закрыть" className="fixed inset-0 z-40 cursor-default" onClick={() => setShowReactions(false)} />}
          {showReactions && (
            <div className={cn("absolute z-50 -top-10 flex items-center gap-0.5 bg-card border rounded-full shadow-lg px-1.5 py-1", msg.is_mine ? "right-0" : "left-0")}>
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
          {msg.reactions && msg.reactions.length > 0 && (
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

  // Regular / voice messages
  return (
    <div
      id={`dm-msg-${msg.id}`}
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
        <DMContextMenu x={ctxMenu.x} y={ctxMenu.y} msg={msg} language={language}
          onReply={() => onReply(msg)} onDelete={() => onDelete(msg.id)} onCopy={handleCopyText}
          onTranslate={handleTranslate} onClose={() => setCtxMenu(null)} />
      )}
      {!msg.is_mine && (
        <Avatar className="size-8 mt-1 shrink-0">
          {msg.sender_avatar && <AvatarImage src={msg.sender_avatar} />}
          <AvatarFallback className="text-[10px]">{initials}</AvatarFallback>
        </Avatar>
      )}
      <div className={cn("max-w-[75%] min-w-[120px]", msg.is_mine && "items-end")}>
        <div className="relative">
        <div className={cn("rounded-2xl px-3.5 py-2", msg.is_mine ? "bg-primary text-primary-foreground rounded-tr-sm" : "bg-muted rounded-tl-sm")}>
          {msg.reply_preview && (
            <div className={cn("text-[11px] border-l-2 pl-2 mb-1.5 opacity-70 line-clamp-1", msg.is_mine ? "border-primary-foreground/50" : "border-primary")}>
              {formatPreview(msg.reply_preview, language === 'ru')}
            </div>
          )}

          {isVoice && msg.file_url && (
            <>
              <VoiceMessageBubble
                audioUrl={msg.file_url} duration={msg.duration || 0} waveformData={msg.waveform_data || []} isOwn={msg.is_mine}
                transcription={showTranscription ? msg.transcription : null}
                isTranscribing={msg._isTranscribing}
                isTranslating={msg._isTranslating}
                onTranscribe={() => {
                  if (msg.transcription) { setShowTranscription(!showTranscription) }
                  else { setShowTranscription(true); onTranscribe(msg.id) }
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
          {!isVoice && msg.text && (() => {
            const displayText = msg._translated && msg._translatedText ? msg._translatedText : msg.text
            const vacancy = decodeVacancyCard(msg.text)
            if (vacancy) return <VacancyCard data={vacancy} isOwn={msg.is_mine} />
            const poll = decodePoll(msg.text)
            if (poll) return <PollCard data={poll} messageId={msg.id} isOwn={msg.is_mine} />
            const location = decodeLocation(msg.text)
            if (location) return <LocationCard data={location} isOwn={msg.is_mine} />
            return (
              <>
                <p className="text-sm whitespace-pre-wrap break-words">{displayText}</p>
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
            )
          })()}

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
              <div className="absolute inset-0 flex items-center justify-center bg-black/20 rounded-lg group-hover:bg-black/30 transition-colors">
                <div className="size-12 rounded-full bg-black/60 flex items-center justify-center">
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
            {formatTime(msg.created_at, language)}
            {msg.is_mine && !msg._uploading && <DoubleCheckIcon className="w-3.5 h-3" />}
          </p>
        </div>

        {/* Smiley button on hover */}
        {hovered && !showReactions && (
          <div className={cn("absolute z-20", msg.is_mine ? "-left-9" : "-right-9")} style={{ top: '50%', transform: 'translateY(-50%)' }}>
            <button type="button" onClick={() => setShowReactions(true)} className="size-7 rounded-full bg-card border shadow-md flex items-center justify-center hover:bg-accent transition-colors">
              <SmilePlus className="size-4 text-muted-foreground" />
            </button>
          </div>
        )}
        {showReactions && <button type="button" aria-label="Закрыть" className="fixed inset-0 z-40 cursor-default" onClick={() => setShowReactions(false)} />}
        {showReactions && (
          <div className={cn("absolute z-50 -top-10 flex items-center gap-0.5 bg-card border rounded-full shadow-lg px-1.5 py-1", msg.is_mine ? "right-0" : "left-0")}>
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
        </div>

        {/* Reactions */}
        {msg.reactions && msg.reactions.length > 0 && (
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
type DMRelation = { muted: boolean; blockedByMe: boolean; blockedByThem: boolean }

function ChatArea({
  targetUserId, targetUserName, targetUserAvatar, relation,
  messages, hasMore, loading,
  onSend, onFileUpload, onVoiceSend, onVideoSend, onDelete, onReaction, onTranscribe, onTranslate, onReply, onLoadMore, onBack,
  onShowInfo, onToggleMute, onToggleBlock, onDeleteChat,
}: {
  targetUserId: string
  targetUserName: string
  targetUserAvatar: string | null
  relation: DMRelation
  messages: DMMessage[]
  hasMore: boolean
  loading: boolean
  onSend: (text: string, replyToId?: number) => void
  onFileUpload: (file: File, text?: string, replyToId?: number) => void
  onVoiceSend: (blob: Blob, duration: number, waveform: number[], replyToId?: number) => void
  onVideoSend: (blob: Blob, duration: number, thumbnail: string, replyToId?: number) => void
  onDelete: (msgId: number) => void
  onReaction: (msgId: number, emoji: string, reacted: boolean) => void
  onTranscribe: (msgId: number) => void
  onTranslate: (msgId: number) => void
  onReply: (msg: DMMessage) => void
  onLoadMore: () => void
  onBack: () => void
  onShowInfo: () => void
  onToggleMute: () => void
  onToggleBlock: () => void
  onDeleteChat: () => void
}) {
  const { muted: isMuted, blockedByMe: isBlockedByMe, blockedByThem: isBlockedByThem } = relation
  const { language, theme } = useAppStore()
  const [cs, setCs] = useState({
    text: '',
    replyTo: null as DMMessage | null,
    recordingMode: 'none' as 'none' | 'voice' | 'video',
    mediaMode: 'mic' as 'mic' | 'video',
    showPlusMenu: false,
    showPollCreate: false,
    showVacancyPicker: false,
    showLocationPicker: false,
    pendingVacancy: null as VacancyCardData | null,
    mediaViewer: null as { url: string; type: 'image' | 'video'; name?: string } | null,
    showInputEmoji: false,
    showScrollDown: false,
    unreadInChat: 0,
  })
  const { text, replyTo, recordingMode, mediaMode, showPlusMenu, showPollCreate, showVacancyPicker, showLocationPicker, pendingVacancy, showInputEmoji, showScrollDown, unreadInChat } = cs
  const t = T[language as keyof typeof T] ?? T.en
  const setShowScrollDown = (v: boolean) => setCs(s => ({ ...s, showScrollDown: v }))
  const setUnreadInChat = (v: number | ((p: number) => number)) => setCs(s => ({ ...s, unreadInChat: typeof v === 'function' ? v(s.unreadInChat) : v }))
  const setText = (v: string) => setCs(s => ({ ...s, text: v }))
  const setReplyTo = (v: DMMessage | null) => setCs(s => ({ ...s, replyTo: v }))
  const setRecordingMode = (v: 'none' | 'voice' | 'video') => setCs(s => ({ ...s, recordingMode: v }))
  const setMediaMode = (v: 'mic' | 'video' | ((p: 'mic' | 'video') => 'mic' | 'video')) => setCs(s => ({ ...s, mediaMode: typeof v === 'function' ? v(s.mediaMode) : v }))
  const setShowPlusMenu = (v: boolean) => setCs(s => ({ ...s, showPlusMenu: v }))
  const setShowPollCreate = (v: boolean) => setCs(s => ({ ...s, showPollCreate: v }))
  const setShowVacancyPicker = (v: boolean) => setCs(s => ({ ...s, showVacancyPicker: v }))
  const setPendingVacancy = (v: VacancyCardData | null) => setCs(s => ({ ...s, pendingVacancy: v }))
  const virtuosoRef = useRef<any>(null)
  const isAtBottomRef = useRef(true)
  const lastMessageCountRef = useRef(messages.length)
  const appliedInitialScrollRef = useRef<string | null>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const photoInputRef = useRef<HTMLInputElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const mediaClickTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  const initials = targetUserName.split(' ').map(w => w[0]).join('').toUpperCase().slice(0, 2)

  const scrollToBottom = useCallback(() => {
    virtuosoRef.current?.scrollToIndex({ index: 'LAST', behavior: 'smooth' })
  }, [])

  useEffect(() => {
    lastMessageCountRef.current = messages.length
    appliedInitialScrollRef.current = null
    // react-doctor-disable-next-line react-doctor/no-adjust-state-on-prop-change
    setUnreadInChat(0)
  // react-doctor-disable-next-line react-doctor/exhaustive-deps
  }, [targetUserId])

  // Commit initial counter once messages are loaded; Virtuoso handles the scroll
  useEffect(() => {
    if (appliedInitialScrollRef.current === targetUserId) return
    if (!messages.length) return
    appliedInitialScrollRef.current = targetUserId
    const firstUnreadIdx = messages.findIndex(m => !m.is_read && !m.is_mine)
    if (firstUnreadIdx >= 0) {
      isAtBottomRef.current = false
      // react-doctor-disable-next-line react-doctor/no-derived-state react-doctor/no-pass-data-to-parent
      setUnreadInChat(messages.slice(firstUnreadIdx).filter(m => !m.is_mine && !m.is_read).length)
    } else {
      // react-doctor-disable-next-line react-doctor/no-adjust-state-on-prop-change
      setUnreadInChat(0)
    }
  // react-doctor-disable-next-line react-doctor/exhaustive-deps
  }, [targetUserId, messages.length])

  // Incremental growth: count unread or mark-read depending on scroll position
  useEffect(() => {
    const prev = lastMessageCountRef.current
    lastMessageCountRef.current = messages.length
    if (messages.length <= prev) return
    if (appliedInitialScrollRef.current !== targetUserId) return
    const latest = messages[messages.length - 1]
    if (!latest) return
    if (latest.is_mine || isAtBottomRef.current) {
      api.markDMRead(targetUserId).catch(() => {})
      // react-doctor-disable-next-line react-doctor/no-adjust-state-on-prop-change
      setUnreadInChat(0)
    } else {
      // react-doctor-disable-next-line react-doctor/no-derived-state
      setUnreadInChat(n => n + (messages.length - prev))
    }
  // react-doctor-disable-next-line react-doctor/exhaustive-deps
  }, [messages.length])

  const handleSend = () => {
    if (pendingVacancy) {
      onSend(encodeVacancyCard(pendingVacancy), replyTo?.id)
      setPendingVacancy(null)
    }
    if (text.trim()) {
      onSend(text.trim(), replyTo?.id)
    }
    if (!pendingVacancy && !text.trim()) return
    setText('')
    setReplyTo(null)
    isAtBottomRef.current = true
  }

  const handleSendLocation = (lat: number, lng: number, address?: string) => {
    onSend(encodeLocation({ lat, lng, address }), replyTo?.id)
    setReplyTo(null)
    setCs(s => ({ ...s, showLocationPicker: false }))
  }

  const handleKeyDown = (e: any) => {
    if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); handleSend() }
  }

  const handleFileChange = (e: any) => {
    const file = e.target.files?.[0]
    if (file) {
      onFileUpload(file, text.trim() || undefined, replyTo?.id)
      setText(''); setReplyTo(null); e.target.value = ''
      isAtBottomRef.current = true; setTimeout(scrollToBottom, 50)
    }
  }

  useEffect(() => {
    const el = textareaRef.current
    if (el) { el.style.height = 'auto'; el.style.height = Math.min(el.scrollHeight, 120) + 'px' }
  }, [text])

  // Handle reply from parent
  const handleReplyFromBubble = useCallback((msg: DMMessage) => {
    setReplyTo(msg)
    textareaRef.current?.focus()
  }, [])

  const handleMediaOpen = useCallback((m: { url: string; type: 'image' | 'video'; name?: string }) => {
    setCs(s => ({ ...s, mediaViewer: m }))
  }, [])

  // Group messages by date
  const groups = useMemo(() => {
    const g: { date: string; messages: DMMessage[] }[] = []
    let currentDate = ''
    for (const msg of messages) {
      const date = formatDate(msg.created_at, language)
      if (date !== currentDate) { currentDate = date; g.push({ date, messages: [msg] }) }
      else g[g.length - 1].messages.push(msg)
    }
    return g
  }, [messages, language])
  const groupCounts = useMemo(() => groups.map(g => g.messages.length), [groups])
  const flatMessages = useMemo(() => groups.flatMap(g => g.messages), [groups])

  const firstUnreadFlatIdx = useMemo(
    () => flatMessages.findIndex(m => !m.is_read && !m.is_mine),
    [flatMessages],
  )

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="h-14 flex items-center gap-3 px-4 border-b shrink-0">
        <Button variant="ghost" size="icon" className="md:hidden size-8" onClick={onBack}>
          <ArrowLeft className="size-4" />
        </Button>
        <Avatar className="size-9 shrink-0">
          {targetUserAvatar && <AvatarImage src={targetUserAvatar} />}
          <AvatarFallback className="text-xs">{initials}</AvatarFallback>
        </Avatar>
        <div className="flex-1 min-w-0 flex items-center gap-1.5">
          <h3 className="font-semibold text-sm truncate">{targetUserName}</h3>
          {isMuted && <BellOff className="size-3.5 text-muted-foreground shrink-0" aria-label={t.muteOn} />}
        </div>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="size-8" aria-label={t.chatMenu}>
              <MoreVertical className="size-4" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-52">
            <DropdownMenuItem onClick={onShowInfo}>
              <Info className="size-4 mr-2" />{t.info}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onToggleMute}>
              {isMuted
                ? <><Bell className="size-4 mr-2" />{t.unmute}</>
                : <><BellOff className="size-4 mr-2" />{t.mute}</>}
            </DropdownMenuItem>
            <DropdownMenuItem onClick={onToggleBlock} className={isBlockedByMe ? '' : 'text-red-500 focus:text-red-500 dark:text-yellow-400 dark:focus:text-yellow-400'}>
              <Ban className="size-4 mr-2" />{isBlockedByMe ? t.unblock : t.block}
            </DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={onDeleteChat} className="text-red-500 focus:text-red-500 dark:text-yellow-400 dark:focus:text-yellow-400">
              <Trash2 className="size-4 mr-2" />{t.deleteChat}
            </DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>

      {/* Messages */}
      <div className="flex-1 overflow-hidden relative">
        {loading && messages.length === 0 && (
          <div className="flex justify-center py-3"><div className="size-5 rounded-full border-2 border-primary border-t-transparent animate-spin" /></div>
        )}
        {flatMessages.length > 0 && (
          <GroupedVirtuoso
            ref={virtuosoRef}
            groupCounts={groupCounts}
            groupContent={(index) => (
              <div className="flex items-center justify-center my-3 sticky top-0 z-10">
                <span className="text-[11px] bg-muted px-3 py-1 rounded-full text-muted-foreground font-medium">{groups[index]?.date}</span>
              </div>
            )}
            itemContent={(index) => {
              const msg = flatMessages[index]
              if (!msg) return null
              return (
                <DMMessageBubble
                  key={msg.id}
                  msg={msg}
                  onReaction={onReaction}
                  onReply={handleReplyFromBubble}
                  onDelete={onDelete}
                  onTranscribe={onTranscribe}
                  onTranslate={onTranslate}
                  onMediaOpen={handleMediaOpen}
                />
              )
            }}
            components={{
              Header: () => hasMore ? (
                <div className="flex justify-center py-3">
                  <div className={loading ? "size-5 rounded-full border-2 border-primary border-t-transparent animate-spin" : ""} />
                </div>
              ) : null,
            }}
            key={targetUserId}
            followOutput="smooth"
            initialTopMostItemIndex={firstUnreadFlatIdx >= 0 ? firstUnreadFlatIdx : flatMessages.length - 1}
            atBottomStateChange={(atBottom) => {
              isAtBottomRef.current = atBottom
              setShowScrollDown(!atBottom)
              if (atBottom && appliedInitialScrollRef.current === targetUserId) {
                setUnreadInChat(0)
                api.markDMRead(targetUserId).catch(() => {})
              }
            }}
            startReached={() => { if (hasMore && !loading) onLoadMore() }}
            className="h-full"
          />
        )}

        {/* Scroll to bottom button with unread counter */}
        {showScrollDown && (
          <div className="absolute bottom-24 right-6 z-10">
            <Button
              size="icon"
              variant="secondary"
              className="rounded-full shadow-lg relative"
              onClick={() => {
                virtuosoRef.current?.scrollToIndex({ index: 'LAST', behavior: 'smooth' })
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
      </div>

      {(isBlockedByMe || isBlockedByThem) ? (
        <div className="border-t p-4 bg-muted/30 flex items-center justify-center gap-2">
          <Ban className="size-4 text-muted-foreground" />
          <p className="text-sm text-center text-muted-foreground">
            {isBlockedByMe ? t.blockedByMeBanner : t.blockedByThemBanner}
          </p>
        </div>
      ) : (<>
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

      {/* Reply bar */}
      {replyTo && (
        <div className="px-4 py-2 bg-muted/50 border-t flex items-center gap-2">
          <Reply className="size-4 text-primary shrink-0" />
          <p className="flex-1 text-xs text-muted-foreground truncate">{formatPreview(replyTo.text, language === 'ru') || '[медиа]'}</p>
          <Button variant="ghost" size="icon" className="size-6" onClick={() => setReplyTo(null)}>
            <X className="size-3" />
          </Button>
        </div>
      )}

      {/* Input area */}
      {recordingMode !== 'none' ? (
        <div className="border-t p-3">
          {recordingMode === 'voice' ? (
            <VoiceRecorder
              onSend={(blob, dur, wf) => { onVoiceSend(blob, dur, wf, replyTo?.id); setRecordingMode('none'); setReplyTo(null) }}
              onCancel={() => setRecordingMode('none')}
            />
          ) : (
            <VideoNoteRecorder
              onSend={(blob, dur, thumb) => { onVideoSend(blob, dur, thumb, replyTo?.id); setRecordingMode('none'); setReplyTo(null) }}
              onCancel={() => setRecordingMode('none')}
            />
          )}
        </div>
      ) : (
        <div className="border-t p-3">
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
              onClose={() => setCs(s => ({ ...s, showLocationPicker: false }))}
            />
          )}
          <div className="flex items-center gap-2">
            <input aria-label="Выбор файла" ref={fileInputRef} type="file" className="hidden" onChange={handleFileChange} />
            <input aria-label="Выбор файла" ref={photoInputRef} type="file" className="hidden" accept="image/*,video/*" onChange={handleFileChange} />
            <div className="relative">
              <Button variant="ghost" size="icon" className="shrink-0 size-9 [&_svg]:!size-5"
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
                    onClick={() => { setShowPlusMenu(false); setCs(s => ({ ...s, showLocationPicker: true })) }}>
                    <MapPin className="size-4 text-red-500" />
                    {language === 'ru' ? 'Местоположение' : 'Location'}
                  </button>
                </div>
              )}
            </div>

            <div className="flex-1 relative">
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
                        setText(newText)
                        setTimeout(() => {
                          const pos = start + emoji.native.length
                          el.setSelectionRange(pos, pos)
                          el.focus()
                        }, 0)
                      } else {
                        setCs(s => ({ ...s, text: s.text + emoji.native }))
                      }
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
              <textarea aria-label="Сообщение..."
                ref={textareaRef}
                value={text}
                onChange={e => setText(e.target.value)}
                onKeyDown={handleKeyDown}
                placeholder={language === 'ru' ? 'Сообщение...' : 'Message...'}
                className="w-full resize-none bg-muted rounded-2xl pl-3.5 pr-10 py-2.5 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30 overflow-y-auto"
                style={{ minHeight: '38px' }}
                rows={1}
              />
              <button
                type="button"
                onClick={() => setCs(s => ({ ...s, showInputEmoji: !s.showInputEmoji }))}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground transition-colors"
              >
                <Smile className="size-5" />
              </button>
            </div>

            {(text.trim() || pendingVacancy) ? (
              <Button size="icon" className="shrink-0 size-[38px] rounded-xl" onClick={handleSend}>
                <Send className="size-4" />
              </Button>
            ) : (
              <Button
                variant="ghost"
                size="icon"
                className="shrink-0 size-[38px] [&_svg]:!size-6"
                onClick={() => {
                  if (mediaClickTimer.current) {
                    clearTimeout(mediaClickTimer.current)
                    mediaClickTimer.current = null
                    setMediaMode((m) => m === 'mic' ? 'video' : 'mic')
                  } else {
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
        </div>
      )}

      </>)}

      {cs.mediaViewer && (
        <MediaViewer
          items={[cs.mediaViewer]}
          onClose={() => setCs(s => ({ ...s, mediaViewer: null }))}
        />
      )}
    </div>
  )
}

// ---------- Empty State ----------
function EmptyChat() {
  const { language } = useAppStore()
  return (
    <div className="flex flex-col items-center justify-center h-full text-muted-foreground">
      <MessageCircle className="size-16 mb-4 opacity-20" />
      <p className="text-sm">{language === 'ru' ? 'Выберите собеседника' : 'Select a conversation'}</p>
    </div>
  )
}

// ---------- Main Component ----------
export default function DirectMessages() {
  const { userId: paramUserId } = useParams<{ userId?: string }>()
  const [searchParams, setSearchParams] = useSearchParams()
  const navigate = useNavigate()
  const { user, language } = useAppStore()
  const { resetDM, setDMUnread } = useWsNotifStore()

  const cache = useChatCache()
  const [st, setSt] = useState({
    activeUserId: (paramUserId || null) as string | null,
    activeUserName: '', activeUserAvatar: null as string | null,
    loading: false, showSearch: false, convsLoading: !cache.convsLoaded,
    deleteTarget: null as DMConversation | null,
    showInfoFor: null as string | null,
    blockConfirmFor: null as { user_id: string; user_name: string } | null,
  })
  // react-doctor-disable-next-line react-doctor/no-event-handler
  const { activeUserId, activeUserName, activeUserAvatar, loading, showSearch, convsLoading, deleteTarget, showInfoFor, blockConfirmFor } = st
  const t = T[language as keyof typeof T] ?? T.en
  const setShowInfoFor = (v: string | null) => setSt(s => ({ ...s, showInfoFor: v }))
  const setBlockConfirmFor = (v: { user_id: string; user_name: string } | null) => setSt(s => ({ ...s, blockConfirmFor: v }))
  const conversations = cache.conversations
  const messages = activeUserId ? (cache.dmMessages[activeUserId] || []) : []
  const hasMore = activeUserId ? (cache.dmHasMore[activeUserId] ?? true) : true
  const setConversations = (v: DMConversation[] | ((p: DMConversation[]) => DMConversation[])) => {
    const next = typeof v === 'function' ? v(cache.conversations) : v
    cache.setConversations(next)
  }
  const setActiveUserId = (v: string | null) => setSt(s => ({ ...s, activeUserId: v }))
  const setActiveUserName = (v: string) => setSt(s => ({ ...s, activeUserName: v }))
  const setActiveUserAvatar = (v: string | null) => setSt(s => ({ ...s, activeUserAvatar: v }))
  const setMessages = (v: DMMessage[] | ((p: DMMessage[]) => DMMessage[])) => {
    if (!activeUserId) return
    if (typeof v === 'function') {
      cache.updateDMMessage(activeUserId, v)
    } else {
      cache.setDMMessages(activeUserId, v)
    }
  }
  const setLoading = (v: boolean) => setSt(s => ({ ...s, loading: v }))
  const setHasMore = (v: boolean) => { if (activeUserId) cache.setDMHasMore(activeUserId, v) }
  const setShowSearch = (v: boolean) => setSt(s => ({ ...s, showSearch: v }))
  const setConvsLoading = (v: boolean) => setSt(s => ({ ...s, convsLoading: v }))
  const setDeleteTarget = (v: DMConversation | null) => setSt(s => ({ ...s, deleteTarget: v }))
  const optimisticIdRef = useRef(-1)

  const dmHighlightParam = searchParams.get('highlight')
  const dmHighlightRef = useRef<number | null>(null)

  // Sync URL userId → activeUserId
  useEffect(() => {
    if (paramUserId && paramUserId !== activeUserId) {
      setActiveUserId(paramUserId)
    }
  // react-doctor-disable-next-line react-doctor/exhaustive-deps
  }, [paramUserId])

  // Load conversations (skip if cached)
  // react-doctor-disable-next-line react-doctor/no-cascading-set-state
  useEffect(() => {
    if (!isProUser(user)) return
    if (cache.convsLoaded) {
      setConvsLoading(false)
      return
    }
    api.getDMConversations().then((convs) => {
      cache.setConversations(convs)
      setConvsLoading(false)
      const counts: Record<string, number> = {}
      convs.forEach(c => { if (c.unread_count > 0) counts[c.user_id] = c.unread_count })
      setDMUnread(counts)
    }).catch(() => setConvsLoading(false))
  // react-doctor-disable-next-line react-doctor/exhaustive-deps
  }, [user])

  // Load messages when active user or highlight changes (skip if cached)
  // react-doctor-disable-next-line react-doctor/no-cascading-set-state
  useEffect(() => {
    if (!activeUserId || activeUserId === NEURO_LAWYER_ID) return
    const aroundId = dmHighlightParam ? parseInt(dmHighlightParam) : undefined
    if (aroundId) dmHighlightRef.current = aroundId

    setActiveDMUser(activeUserId)
    resetDM(activeUserId)

    const conv = cache.conversations.find((c: DMConversation) => c.user_id === activeUserId)
    if (conv) {
      setSt(s => ({ ...s, activeUserName: conv.user_name, activeUserAvatar: conv.user_avatar }))
    }

    // Use cached messages if available and no highlight jump
    const cached = cache.dmMessages[activeUserId]
    if (cached && cached.length > 0 && !aroundId) {
      setLoading(false)
      return () => setActiveDMUser(null)
    }

    setLoading(true)
    api.getDMMessages(activeUserId, undefined, aroundId).then((msgs) => {
      cache.setDMMessages(activeUserId, msgs)
      cache.setDMHasMore(activeUserId, msgs.length >= 50)
      setLoading(false)
    }).catch(() => setLoading(false))

    return () => setActiveDMUser(null)
  // react-doctor-disable-next-line react-doctor/exhaustive-deps
  }, [activeUserId, dmHighlightParam])

  // Scroll to highlighted DM message after messages render
  useEffect(() => {
    const targetId = dmHighlightRef.current
    if (!targetId || messages.length === 0) return
    if (!messages.some(m => m.id === targetId)) return
    const timer = setTimeout(() => {
      const el = document.getElementById(`dm-msg-${targetId}`)
      if (el) {
        el.scrollIntoView({ behavior: 'smooth', block: 'center' })
        el.style.transition = 'background-color 0.3s'
        el.style.backgroundColor = 'rgba(59,130,246,0.25)'
        setTimeout(() => { el.style.backgroundColor = '' }, 2500)
      }
      dmHighlightRef.current = null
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
    if (data.type === 'new_dm' && data.conversation_user_id) {
      const msg = (data as any).message
      if (!msg) return

      setConversations((prev) => {
        const existing = prev.find(c => c.user_id === data.conversation_user_id)
        if (existing) {
          return prev.map(c =>
            c.user_id === data.conversation_user_id
              ? { ...c, last_message: dmPreview(msg), last_message_at: msg.created_at }
              : c
          ).sort((a, b) => {
            if (!a.last_message_at) return 1
            if (!b.last_message_at) return -1
            return new Date(b.last_message_at).getTime() - new Date(a.last_message_at).getTime()
          })
        } else {
          // peer_* (the conversation partner) comes from the server; for our
          // own echo msg.sender_name is *us*, so never use it as the row name.
          const ev = data as any
          return [{
            id: msg.conversation_id,
            user_id: data.conversation_user_id!,
            user_name: ev.peer_name ?? msg.sender_name,
            user_avatar: ev.peer_avatar ?? msg.sender_avatar,
            user_job_title: null,
            last_message: dmPreview(msg),
            last_message_at: msg.created_at,
            unread_count: 0,
          }, ...prev]
        }
      })

      const uid = data.conversation_user_id!
      if (uid === activeUserId) {
        setMessages((prev) => {
          if (prev.some(m => m.id === msg.id)) return prev
          return [...prev, msg]
        })
      } else {
        cache.appendDMMessages(uid, [msg])
      }
    }

    if (data.type === 'dm_deleted' && (data as any).message_id) {
      const msgId = (data as any).message_id as number
      setMessages((prev) => prev.filter(m => m.id !== msgId))
      deleteDMMessage(msgId)
    }

    if (data.type === 'dm_reaction' && (data as any).message_id) {
      const { message_id, reactions } = data as any
      setMessages((prev) => prev.map(m =>
        m.id === message_id ? { ...m, reactions: reactions || [] } : m
      ))
    }

    if (data.type === 'dm_conversation_deleted') {
      const { deleted_by } = data as any
      setConversations((prev) => prev.filter(c => c.user_id !== deleted_by))
      deleteDMConversation(deleted_by)
      if (activeUserId === deleted_by) {
        setActiveUserId(null)
        setMessages([])
        navigate('/messages', { replace: true })
      }
    }
  // react-doctor-disable-next-line react-doctor/exhaustive-deps
  }, [activeUserId]))

  const handleSelectConv = (userId: string) => {
    setActiveUserId(userId)
    navigate(`/messages/${userId}`, { replace: true })
  }

  const handleSelectSearchUser = (u: DMSearchUser) => {
    setShowSearch(false)
    setActiveUserId(u.id)
    setActiveUserName(u.name)
    setActiveUserAvatar(u.avatar_url)
    navigate(`/messages/${u.id}`, { replace: true })
    setConversations((prev) => {
      if (prev.some(c => c.user_id === u.id)) return prev
      return [{ id: 0, user_id: u.id, user_name: u.name, user_avatar: u.avatar_url, user_job_title: u.job_title, last_message: null, last_message_at: null, unread_count: 0 }, ...prev]
    })
  }

  const handleDeleteConversation = async (forAll: boolean) => {
    if (!deleteTarget) return
    try {
      await api.deleteDMConversation(deleteTarget.id, forAll)
      setConversations(prev => prev.filter(c => c.user_id !== deleteTarget.user_id))
      if (activeUserId === deleteTarget.user_id) {
        setActiveUserId(null)
        setMessages([])
        navigate('/messages', { replace: true })
      }
      toast.success(language === 'ru' ? 'Чат удалён' : 'Chat deleted')
    } catch {
      toast.error(language === 'ru' ? 'Ошибка удаления' : 'Delete failed')
    }
    setDeleteTarget(null)
  }

  const activeConv = activeUserId ? conversations.find(c => c.user_id === activeUserId) : null

  const handleToggleMute = async () => {
    if (!activeUserId || !activeConv) return
    const next = !activeConv.is_muted
    try {
      if (next) await api.muteDMConversation(activeUserId)
      else await api.unmuteDMConversation(activeUserId)
      setConversations(prev => prev.map(c => c.user_id === activeUserId ? { ...c, is_muted: next, unread_count: next ? 0 : c.unread_count } : c))
      toast.success(next ? t.muteOn : t.muteOff)
    } catch {
      toast.error(language === 'ru' ? 'Ошибка' : 'Error')
    }
  }

  const handleToggleBlock = async () => {
    if (!activeUserId || !activeConv) return
    if (activeConv.is_blocked_by_me) {
      try {
        await api.unblockDMUser(activeUserId)
        setConversations(prev => prev.map(c => c.user_id === activeUserId ? { ...c, is_blocked_by_me: false } : c))
        toast.success(t.blockOff)
      } catch {
        toast.error(language === 'ru' ? 'Ошибка' : 'Error')
      }
    } else {
      setBlockConfirmFor({ user_id: activeUserId, user_name: activeConv.user_name })
    }
  }

  const confirmBlock = async () => {
    if (!blockConfirmFor) return
    try {
      await api.blockDMUser(blockConfirmFor.user_id)
      setConversations(prev => prev.map(c => c.user_id === blockConfirmFor.user_id ? { ...c, is_blocked_by_me: true } : c))
      toast.success(t.blockOn)
    } catch {
      toast.error(language === 'ru' ? 'Ошибка' : 'Error')
    }
    setBlockConfirmFor(null)
  }

  const handleLoadMore = async () => {
    if (!activeUserId || loading || !hasMore || messages.length === 0) return
    setLoading(true)
    try {
      const older = await api.getDMMessages(activeUserId, messages[0].id)
      if (older.length < 50) setHasMore(false)
      setMessages(prev => [...older, ...prev])
    } catch { /* ignore */ }
    setLoading(false)
  }

  const handleSend = async (text: string, replyToId?: number) => {
    if (!activeUserId || !user) return
    const tempId = optimisticIdRef.current--
    const optimistic: DMMessage = {
      id: tempId, conversation_id: 0, sender_id: user.id,
      sender_name: user.name || 'Вы', sender_avatar: user.avatar_url || null,
      text, message_type: 'text', file_url: null, file_name: null, file_size: null,
      file_content_type: null, duration: null, waveform_data: null, thumbnail_url: null,
      is_read: false, is_mine: true, reply_to_id: replyToId || null, reply_preview: null,
      transcription: null, reactions: [],
      created_at: new Date().toISOString(),
    }
    setMessages(prev => [...prev, optimistic])
    try {
      const msg = await api.sendDMMessage(activeUserId, text, replyToId)
      setMessages(prev => {
        const updated = prev.map(m => m.id === tempId ? msg : m)
        const seen = new Set<number>()
        return updated.filter(m => { if (seen.has(m.id)) return false; seen.add(m.id); return true })
      })
    } catch (err: any) {
      setMessages(prev => prev.filter(m => m.id !== tempId))
      toast.error(err?.message || 'Failed to send')
    }
  }

  const handleFileUpload = async (file: File, text?: string, replyToId?: number) => {
    if (!activeUserId || !user) return
    const tempId = optimisticIdRef.current--
    const optimistic: DMMessage = {
      id: tempId, conversation_id: 0, sender_id: user.id,
      sender_name: user.name || 'Вы', sender_avatar: user.avatar_url || null,
      text: text || null, message_type: 'text',
      file_url: file.type.startsWith('image/') ? URL.createObjectURL(file) : null,
      file_name: file.name, file_size: file.size, file_content_type: file.type,
      duration: null, waveform_data: null, thumbnail_url: null,
      is_read: false, is_mine: true,
      reply_to_id: replyToId || null, reply_preview: null,
      transcription: null, reactions: [],
      created_at: new Date().toISOString(), _uploading: true,
    }
    setMessages(prev => [...prev, optimistic])
    try {
      const msg = await api.uploadDMFile(activeUserId, file, text, replyToId)
      setMessages(prev => {
        const updated = prev.map(m => m.id === tempId ? msg : m)
        const seen = new Set<number>()
        return updated.filter(m => { if (seen.has(m.id)) return false; seen.add(m.id); return true })
      })
    } catch (err: any) {
      setMessages(prev => prev.filter(m => m.id !== tempId))
      toast.error(err?.message || 'Upload failed')
    }
  }

  const handleVoiceSend = async (blob: Blob, duration: number, waveform: number[], replyToId?: number) => {
    if (!activeUserId || !user) return
    const tempId = optimisticIdRef.current--
    const optimistic: DMMessage = {
      id: tempId, conversation_id: 0, sender_id: user.id,
      sender_name: user.name || 'Вы', sender_avatar: user.avatar_url || null,
      text: null, message_type: 'voice',
      file_url: null, file_name: null, file_size: blob.size,
      file_content_type: 'audio/webm', duration, waveform_data: waveform,
      thumbnail_url: null, is_read: false, is_mine: true,
      reply_to_id: replyToId || null, reply_preview: null,
      transcription: null, reactions: [],
      created_at: new Date().toISOString(), _uploading: true,
    }
    setMessages(prev => [...prev, optimistic])
    try {
      const msg = await api.uploadDMVoice(activeUserId, blob, duration, waveform, replyToId)
      setMessages(prev => {
        const updated = prev.map(m => m.id === tempId ? msg : m)
        const seen = new Set<number>()
        return updated.filter(m => { if (seen.has(m.id)) return false; seen.add(m.id); return true })
      })
    } catch (err: any) {
      setMessages(prev => prev.filter(m => m.id !== tempId))
      toast.error(err?.message || 'Failed to send')
    }
  }

  const handleVideoSend = async (blob: Blob, duration: number, thumbnail: string, replyToId?: number) => {
    if (!activeUserId || !user) return
    const tempId = optimisticIdRef.current--
    const optimistic: DMMessage = {
      id: tempId, conversation_id: 0, sender_id: user.id,
      sender_name: user.name || 'Вы', sender_avatar: user.avatar_url || null,
      text: null, message_type: 'video_note',
      file_url: null, file_name: null, file_size: blob.size,
      file_content_type: 'video/webm', duration, waveform_data: null,
      thumbnail_url: thumbnail, is_read: false, is_mine: true,
      reply_to_id: replyToId || null, reply_preview: null,
      transcription: null, reactions: [],
      created_at: new Date().toISOString(), _uploading: true,
    }
    setMessages(prev => [...prev, optimistic])
    try {
      const msg = await api.uploadDMVideoNote(activeUserId, blob, duration, thumbnail, replyToId)
      setMessages(prev => {
        const updated = prev.map(m => m.id === tempId ? msg : m)
        const seen = new Set<number>()
        return updated.filter(m => { if (seen.has(m.id)) return false; seen.add(m.id); return true })
      })
    } catch (err: any) {
      setMessages(prev => prev.filter(m => m.id !== tempId))
      toast.error(err?.message || 'Failed to send')
    }
  }

  const handleDelete = async (msgId: number) => {
    try {
      await api.deleteDMMessage(msgId)
      setMessages(prev => prev.filter(m => m.id !== msgId))
    } catch { toast.error(language === 'ru' ? 'Не удалось удалить' : 'Failed to delete') }
  }

  const handleReaction = async (msgId: number, emoji: string, reacted: boolean) => {
    // Optimistic update
    setMessages(prev => prev.map(m => {
      if (m.id !== msgId) return m
      const reactions = [...(m.reactions || [])]
      if (reacted) {
        const idx = reactions.findIndex(r => r.emoji === emoji)
        if (idx >= 0) {
          if (reactions[idx].count <= 1) reactions.splice(idx, 1)
          else reactions[idx] = { ...reactions[idx], count: reactions[idx].count - 1, reacted: false }
        }
      } else {
        const idx = reactions.findIndex(r => r.emoji === emoji)
        if (idx >= 0) reactions[idx] = { ...reactions[idx], count: reactions[idx].count + 1, reacted: true }
        else reactions.push({ emoji, count: 1, reacted: true })
      }
      return { ...m, reactions }
    }))
    try {
      if (reacted) {
        await api.removeDMReaction(msgId, emoji)
      } else {
        await api.addDMReaction(msgId, emoji)
      }
    } catch { /* ignore */ }
  }

  const handleTranscribe = async (msgId: number) => {
    setMessages(prev => prev.map(m => m.id === msgId ? { ...m, _isTranscribing: true } : m))
    try {
      const transcription = await api.transcribeDMMessage(msgId)
      setMessages(prev => prev.map(m => m.id === msgId ? { ...m, transcription, _isTranscribing: false } : m))
    } catch (err: any) {
      toast.error(err?.message || 'Transcription failed')
      setMessages(prev => prev.map(m => m.id === msgId ? { ...m, _isTranscribing: false } : m))
    }
  }

  const handleTranslate = async (msgId: number) => {
    const msg = messages.find(m => m.id === msgId)
    if (!msg) return

    if (msg._translated) {
      // Toggle off
      setMessages(prev => prev.map(m => m.id === msgId ? { ...m, _translated: false, _translatedText: null } : m))
      return
    }

    const targetLang = language === 'ru' ? 'en' : 'ru'
    setMessages(prev => prev.map(m => m.id === msgId ? { ...m, _isTranslating: true } : m))
    try {
      const result = await api.translateDMMessage(msgId, targetLang)
      setMessages(prev => prev.map(m => m.id === msgId ? {
        ...m,
        _translated: true,
        _translatedText: result.translated_text,
        _isTranslating: false,
        transcription: result.transcription || m.transcription,
      } : m))
    } catch (err: any) {
      toast.error(err?.message || 'Translation failed')
      setMessages(prev => prev.map(m => m.id === msgId ? { ...m, _isTranslating: false } : m))
    }
  }

  const handleReply = useCallback((msg: DMMessage) => {
    // This is handled inside ChatArea
  }, [])

  const showChat = !!activeUserId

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
      {showSearch && <UserSearchModal onSelect={handleSelectSearchUser} onClose={() => setShowSearch(false)} />}
      {deleteTarget && (
        <DeleteConvModal
          userName={deleteTarget.user_name}
          onConfirm={(forAll) => handleDeleteConversation(forAll)}
          onCancel={() => setDeleteTarget(null)}
          language={language}
        />
      )}
      {showInfoFor && (
        <UserInfoModal
          userId={showInfoFor}
          fallbackName={activeConv?.user_name || activeUserName}
          fallbackAvatar={activeConv?.user_avatar || activeUserAvatar}
          onClose={() => setShowInfoFor(null)}
          language={language}
        />
      )}
      {blockConfirmFor && (
        <BlockConfirmModal
          userName={blockConfirmFor.user_name}
          onConfirm={confirmBlock}
          onCancel={() => setBlockConfirmFor(null)}
          language={language}
        />
      )}

      {/* Conversation list */}
      <div className={cn("w-full md:w-80 md:border-r shrink-0 md:block", activeUserId ? "hidden md:block" : "block")}>
        <ConversationList
          conversations={conversations}
          activeUserId={activeUserId}
          onSelect={handleSelectConv}
          onDelete={(conv) => setDeleteTarget(conv)}
        />
      </div>

      {/* Chat area */}
      <div className={cn("flex-1 min-w-0", !activeUserId ? "hidden md:flex md:items-center md:justify-center" : "flex")}>
        {activeUserId === NEURO_LAWYER_ID ? (
          <div className="flex-1 flex flex-col h-full">
            <NeuroLawyerChat language={language} />
          </div>
        ) : showChat ? (
          <div className="flex-1 flex flex-col h-full">
            <ChatArea
              targetUserId={activeUserId!}
              targetUserName={activeUserName}
              targetUserAvatar={activeUserAvatar}
              relation={{
                muted: !!activeConv?.is_muted,
                blockedByMe: !!activeConv?.is_blocked_by_me,
                blockedByThem: !!activeConv?.is_blocked_by_them,
              }}
              messages={messages}
              hasMore={hasMore}
              loading={loading}
              onSend={handleSend}
              onFileUpload={handleFileUpload}
              onVoiceSend={handleVoiceSend}
              onVideoSend={handleVideoSend}
              onDelete={handleDelete}
              onReaction={handleReaction}
              onTranscribe={handleTranscribe}
              onTranslate={handleTranslate}
              onReply={handleReply}
              onLoadMore={handleLoadMore}
              onBack={() => { setActiveUserId(null); navigate('/messages', { replace: true }) }}
              onShowInfo={() => setShowInfoFor(activeUserId!)}
              onToggleMute={handleToggleMute}
              onToggleBlock={handleToggleBlock}
              onDeleteChat={() => activeConv && setDeleteTarget(activeConv)}
            />
          </div>
        ) : (
          <EmptyChat />
        )}
      </div>

    </div>
  )
}
