import { useReducer, useCallback, useEffect } from 'react'
import { createPortal } from 'react-dom'
import { Radio, MessageSquare, Users, X, ChevronDown, ChevronUp, Copy, Check } from 'lucide-react'
import { cn } from '@/src/lib/utils'
import { useAppStore } from '@/src/lib/store'
import { api, type LiveStreamSession } from '@/src/lib/api'
import { toast } from 'sonner'

import { useLiveStream } from './useLiveStream'
import LiveStreamSetup from './LiveStreamSetup'
import LiveStreamPlayer from './LiveStreamPlayer'
import LiveStreamControls from './LiveStreamControls'
import LiveStreamChat from './LiveStreamChat'
import LiveStreamReactions from './LiveStreamReactions'
import LiveStreamViewers from './LiveStreamViewers'

type Tab = 'stream' | 'chat' | 'viewers'
type Layout = 'compact' | 'theater'

interface PanelState {
  tab: Tab
  layout: Layout
  handRaised: boolean
  rtmpInfo: { rtmp_url: string; stream_key: string } | null
  copied: boolean
}

const PANEL_INITIAL: PanelState = {
  tab: 'stream', layout: 'compact', handRaised: false,
  rtmpInfo: null, copied: false,
}

function panelReducer(state: PanelState, action: Partial<PanelState>): PanelState {
  return { ...state, ...action }
}

interface Props {
  slug: string
  channelName: string
  session: LiveStreamSession | null
  isAdmin: boolean
  onClose: () => void
  onStreamStarted: (session: LiveStreamSession) => void
  onStreamEnded: () => void
}

export default function LiveStreamPanel({
  slug, channelName, session, isAdmin,
  onClose, onStreamStarted, onStreamEnded,
}: Props) {
  const { language, user: currentUser } = useAppStore()
  const ru = language === 'ru'
  const [ps, setPs] = useReducer(panelReducer, PANEL_INITIAL)

  const ls = useLiveStream(slug)
  const { state, set } = ls

  // Re-attach video tracks after layout change (theater ⇄ compact) or tab change
  useEffect(() => {
    if (state.phase !== 'live') return
    const id = setTimeout(() => ls.reattachVideo(), 100)
    return () => clearTimeout(id)
  }, [ps.layout, ps.tab, state.phase, ls])

  // Refresh session state on mount to prevent stale session → 409 on start
  useEffect(() => {
    let cancelled = false
    api.getLiveStreamStatus(slug).then(r => {
      if (cancelled) return
      if (r.active && r.session && !session) {
        onStreamStarted(r.session)
      }
    }).catch(() => {})
    return () => { cancelled = true }
  // eslint_disable-next-line react-hooks/exhaustive-deps
  // react-doctor-disable-next-line react-doctor/exhaustive-deps -- intentional effect (data load / livekit / auth / media / mount-only)
  }, [slug])

  const handleStart = useCallback(async (title: string, sourceType: 'device' | 'rtmp') => {
    try {
      const result = await api.startLiveStream(slug, title, sourceType)
      onStreamStarted(result)
      if (sourceType === 'rtmp' && result.rtmp_url) {
        setPs({ rtmpInfo: { rtmp_url: result.rtmp_url, stream_key: result.stream_key } })
      }
      if (sourceType === 'device') {
        await ls.connect()
      }
    } catch (err: any) {
      toast.error(err?.message || 'Failed to start')
    }
  }, [slug, onStreamStarted, ls])

  const handleEnd = useCallback(async () => {
    try {
      await api.endLiveStream(slug)
      await ls.disconnect()
      onStreamEnded()
    } catch { toast.error('Failed to end stream') }
  }, [slug, ls, onStreamEnded])

  const handleJoin = useCallback(async () => {
    await ls.connect()
  }, [ls])

  const handleLeave = useCallback(async () => {
    await ls.disconnect()
    onClose()
  }, [ls, onClose])

  const handleRaiseHand = useCallback(() => {
    if (!currentUser) return
    if (ps.handRaised) {
      ls.lowerHand(currentUser.id)
      setPs({ handRaised: false })
    } else {
      ls.raiseHand(currentUser.id, currentUser.name || 'User')
      setPs({ handRaised: true })
    }
  }, [currentUser, ps.handRaised, ls])

  const handlePromote = useCallback(async (userId: string) => {
    if (!state.sessionId) return
    await api.promoteSpeaker(slug, state.sessionId, userId)
    ls.lowerHand(userId)
  }, [slug, state.sessionId, ls])

  const handleDemote = useCallback(async (userId: string) => {
    if (!state.sessionId) return
    await api.demoteSpeaker(slug, state.sessionId, userId)
  }, [slug, state.sessionId])

  const handleCopyRtmp = useCallback(() => {
    if (!ps.rtmpInfo) return
    navigator.clipboard.writeText(`${ps.rtmpInfo.rtmp_url}\n${ps.rtmpInfo.stream_key}`)
    setPs({ copied: true })
    setTimeout(() => setPs({ copied: false }), 2000)
  }, [ps.rtmpInfo])

  // Setup phase — only for admins when no session is active
  if (!session && isAdmin) {
    return (
      <div className="bg-background">
        <LiveStreamSetup channelName={channelName} slug={slug} ru={ru} onStart={handleStart} onClose={onClose} />
      </div>
    )
  }

  // RTMP info display after starting RTMP stream
  if (ps.rtmpInfo && state.phase === 'idle') {
    return (
      <div className="bg-background p-4 space-y-3">
        <RtmpInfoBlock rtmpInfo={ps.rtmpInfo} ru={ru} copied={ps.copied} onCopy={handleCopyRtmp} />
        <p className="text-xs text-muted-foreground text-center">
          {ru ? 'Вставьте данные в OBS и начните стрим' : 'Paste into OBS and start streaming'}
        </p>
        <button type="button" onClick={handleEnd} className="w-full text-center text-xs text-red-500 hover:underline">
          {ru ? 'Отменить эфир' : 'Cancel stream'}
        </button>
      </div>
    )
  }

  // Not yet connected — show join prompt
  if (state.phase === 'idle' && session) {
    return (
      <div className="bg-background p-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <Radio className="size-5 text-red-500" />
          <div>
            <p className="text-sm font-semibold">{session.title}</p>
            <p className="text-xs text-muted-foreground">{session.host_name}</p>
          </div>
        </div>
        <button type="button" onClick={handleJoin} className="px-4 py-2 rounded-full bg-primary text-primary-foreground text-xs font-medium">
          {ru ? 'Подключиться' : 'Join'}
        </button>
      </div>
    )
  }

  // Connecting
  if (state.phase === 'connecting') {
    return (
      <div className="bg-background flex items-center justify-center py-8 gap-3">
        <div className="size-8 border-2 border-primary border-t-transparent rounded-full animate-spin" />
        <span className="text-sm text-muted-foreground">{ru ? 'Подключение...' : 'Connecting...'}</span>
      </div>
    )
  }

  // Live view
  const tabs: { key: Tab; label: string; icon: typeof Radio }[] = [
    { key: 'stream', label: ru ? 'Эфир' : 'Stream', icon: Radio },
    { key: 'chat', label: ru ? 'Чат' : 'Chat', icon: MessageSquare },
    { key: 'viewers', label: `${state.viewerCount}`, icon: Users },
  ]

  const theaterMode = ps.layout === 'theater'

  const panelContent = (
    <div className={cn(
      "bg-background flex flex-col",
      theaterMode ? "fixed inset-0 z-[9999] size-screen" : "h-full",
    )}>
      {/* Header */}
      <div className="flex items-center justify-between px-3 py-2 border-b shrink-0">
        <div className="flex items-center gap-2">
          {tabs.map(t => (
            <button type="button"
              key={t.key}
              onClick={() => setPs({ tab: t.key })}
              className={cn(
                "flex items-center gap-1 px-2 py-1 text-xs font-medium rounded transition-colors",
                ps.tab === t.key ? "bg-primary/10 text-primary" : "text-muted-foreground hover:text-foreground",
              )}
            >
              <t.icon className="size-3.5" /> {t.label}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-1">
          <button type="button"
            onClick={() => setPs({ layout: ps.layout === 'compact' ? 'theater' : 'compact' })}
            className="size-6 flex items-center justify-center rounded hover:bg-muted text-muted-foreground"
          >
            {ps.layout === 'compact' ? <ChevronUp className="size-4" /> : <ChevronDown className="size-4" />}
          </button>
          <button type="button" onClick={handleLeave} className="size-6 flex items-center justify-center rounded hover:bg-muted text-muted-foreground">
            <X className="size-4" />
          </button>
        </div>
      </div>

      {/* Content */}
      <div className={cn("flex-1 min-h-0 flex flex-col", theaterMode ? "overflow-hidden" : "")}>
        {ps.tab === 'stream' && (
          <div className="p-3 gap-y-2 flex-1 min-h-0 flex flex-col">
            <LiveStreamPlayer
              localVideoRef={ls.localVideoRef}
              remoteVideoRef={ls.remoteVideoRef}
              isHost={state.isHost}
              videoOn={state.videoOn}
              viewerCount={state.viewerCount}
              startedAt={session?.started_at || null}
              fullscreen={ps.layout === 'theater'}
              onToggleFullscreen={() => setPs({ layout: ps.layout === 'compact' ? 'theater' : 'compact' })}
              reactions={state.reactions}
              ru={ru}
            />
            <LiveStreamControls
              isHost={state.isHost}
              audioOn={state.audioOn}
              videoOn={state.videoOn}
              screenSharing={state.screenSharing}
              onToggleAudio={ls.toggleAudio}
              onToggleVideo={ls.toggleVideo}
              onToggleScreenShare={ls.toggleScreenShare}
              onLeave={handleLeave}
              onEndStream={handleEnd}
              onRaiseHand={handleRaiseHand}
              handRaised={ps.handRaised}
              ru={ru}
            />
            <LiveStreamReactions onReact={ls.sendReaction} />
          </div>
        )}

        {ps.tab === 'chat' && (
          <LiveStreamChat
            messages={state.chatMessages}
            chatText={state.chatText}
            onChatTextChange={v => set({ chatText: v })}
            onSend={() => ls.sendChat(state.chatText, currentUser?.name || 'User')}
            pinnedMessage={state.pinnedMessage}
            isHost={state.isHost}
            onPin={ls.pinMessage}
            slowMode={state.slowMode}
            ru={ru}
          />
        )}

        {ps.tab === 'viewers' && (
          <LiveStreamViewers
            participants={state.participants}
            raisedHands={state.raisedHands}
            isHost={state.isHost}
            currentUserId={currentUser?.id || ''}
            onPromote={handlePromote}
            onDemote={handleDemote}
            onDismissHand={ls.lowerHand}
            ru={ru}
          />
        )}
      </div>
    </div>
  )

  return theaterMode ? createPortal(panelContent, document.body) : panelContent
}

function RtmpInfoBlock({ rtmpInfo, ru, copied, onCopy }: {
  rtmpInfo: { rtmp_url: string; stream_key: string }
  ru: boolean; copied: boolean; onCopy: () => void
}) {
  return (
    <div className="rounded-xl bg-muted p-3 space-y-2">
      <p className="text-xs font-semibold">{ru ? 'Данные для OBS' : 'OBS Settings'}</p>
      <div className="space-y-1">
        <p className="text-[10px] text-muted-foreground">RTMP URL</p>
        <div className="bg-background rounded px-2 py-1.5 text-xs font-mono break-all">{rtmpInfo.rtmp_url}</div>
      </div>
      <div className="space-y-1">
        <p className="text-[10px] text-muted-foreground">{ru ? 'Ключ потока' : 'Stream Key'}</p>
        <div className="bg-background rounded px-2 py-1.5 text-xs font-mono break-all">{rtmpInfo.stream_key}</div>
      </div>
      <button type="button" onClick={onCopy} className="flex items-center gap-1 text-xs text-primary hover:underline">
        {copied ? <Check className="size-3" /> : <Copy className="size-3" />}
        {copied ? (ru ? 'Скопировано' : 'Copied') : (ru ? 'Копировать' : 'Copy')}
      </button>
    </div>
  )
}
