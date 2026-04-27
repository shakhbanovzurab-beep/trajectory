import { useState, useEffect, useRef, useCallback } from 'react'
import { api } from '@/src/lib/api'
import { toast } from 'sonner'

export interface LiveParticipant {
  id: string
  name: string
  audioOn: boolean
  videoOn: boolean
  isHost: boolean
}

export interface ChatMsg {
  id: string
  name: string
  text: string
  time: string
  pinned?: boolean
}

interface LiveStreamState {
  phase: 'idle' | 'connecting' | 'live'
  isHost: boolean
  sessionId: number | null
  audioOn: boolean
  videoOn: boolean
  screenSharing: boolean
  participants: LiveParticipant[]
  chatMessages: ChatMsg[]
  chatText: string
  viewerCount: number
  raisedHands: { userId: string; userName: string }[]
  pinnedMessage: ChatMsg | null
  slowMode: number // 0 = off, >0 = seconds
  reactions: { id: string; emoji: string }[]
}

const INITIAL_STATE: LiveStreamState = {
  phase: 'idle', isHost: false, sessionId: null,
  audioOn: true, videoOn: false, screenSharing: false,
  participants: [], chatMessages: [], chatText: '',
  viewerCount: 0, raisedHands: [], pinnedMessage: null,
  slowMode: 0, reactions: [],
}

export function useLiveStream(slug: string) {
  const [state, setState] = useState<LiveStreamState>(INITIAL_STATE)
  const set = useCallback(
    (u: Partial<LiveStreamState>) => setState(s => ({ ...s, ...u })),
    [],
  )
  const roomRef = useRef<any>(null)
  const localVideoRef = useRef<HTMLVideoElement | null>(null)
  const remoteVideoRef = useRef<HTMLVideoElement | null>(null)
  const localTrackRef = useRef<any>(null)
  const remoteTrackRef = useRef<any>(null)
  const viewerTimerRef = useRef<ReturnType<typeof setInterval>>(null)

  const attachTrackToElement = (track: any, el: HTMLVideoElement | null) => {
    if (!track || !el) return
    try {
      track.attach(el)
      const p = el.play?.()
      if (p && typeof p.catch === 'function') p.catch(() => {})
    } catch { /* ignore */ }
  }

  const localVideoCallback = useCallback((el: HTMLVideoElement | null) => {
    localVideoRef.current = el
    if (el && localTrackRef.current) attachTrackToElement(localTrackRef.current, el)
  }, [])

  const remoteVideoCallback = useCallback((el: HTMLVideoElement | null) => {
    remoteVideoRef.current = el
    if (el && remoteTrackRef.current) attachTrackToElement(remoteTrackRef.current, el)
  }, [])

  const syncParticipants = useCallback((room: any, hostId?: string) => {
    const parts: LiveParticipant[] = []
    const lp = room.localParticipant
    parts.push({
      id: lp.identity, name: lp.name || lp.identity,
      audioOn: lp.isMicrophoneEnabled, videoOn: lp.isCameraEnabled,
      isHost: lp.identity === hostId,
    })
    for (const [, rp] of room.remoteParticipants) {
      parts.push({
        id: rp.identity, name: rp.name || rp.identity,
        audioOn: rp.isMicrophoneEnabled, videoOn: rp.isCameraEnabled,
        isHost: rp.identity === hostId,
      })
    }
    set({ participants: parts, viewerCount: parts.length })
  }, [set])

  const attachLocalVideo = useCallback((room: any) => {
    const lp = room.localParticipant
    const pubs = lp.videoTrackPublications ?? lp.trackPublications
    if (!pubs) return
    for (const [, pub] of pubs) {
      const src = pub.source ?? pub.track?.source
      const kind = pub.kind ?? pub.track?.kind
      if (kind === 'video' && src !== 'screen_share' && pub.track) {
        localTrackRef.current = pub.track
        attachTrackToElement(pub.track, localVideoRef.current)
        return
      }
    }
  }, [])

  const attachRemoteTracks = useCallback((room: any) => {
    for (const [, rp] of room.remoteParticipants) {
      const pubs = rp.videoTrackPublications ?? rp.trackPublications
      if (!pubs) continue
      for (const [, pub] of pubs) {
        const kind = pub.kind ?? pub.track?.kind
        if (kind === 'video' && pub.track) {
          remoteTrackRef.current = pub.track
          attachTrackToElement(pub.track, remoteVideoRef.current)
          return
        }
      }
    }
  }, [])

  const handleDataMessage = useCallback((payload: Uint8Array) => {
    try {
      const msg = JSON.parse(new TextDecoder().decode(payload))
      if (msg.type === 'chat') {
        setState(s => ({ ...s, chatMessages: [...s.chatMessages, msg] }))
      } else if (msg.type === 'reaction') {
        const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
        setState(s => ({ ...s, reactions: [...s.reactions, { id, emoji: msg.emoji }] }))
        setTimeout(() => {
          setState(s => ({ ...s, reactions: s.reactions.filter(r => r.id !== id) }))
        }, 2500)
      } else if (msg.type === 'raise_hand') {
        setState(s => ({
          ...s,
          raisedHands: s.raisedHands.some(h => h.userId === msg.userId)
            ? s.raisedHands
            : [...s.raisedHands, { userId: msg.userId, userName: msg.userName }],
        }))
      } else if (msg.type === 'lower_hand') {
        setState(s => ({
          ...s, raisedHands: s.raisedHands.filter(h => h.userId !== msg.userId),
        }))
      } else if (msg.type === 'pin') {
        setState(s => ({ ...s, pinnedMessage: msg }))
      } else if (msg.type === 'slow_mode') {
        set({ slowMode: msg.interval || 0 })
      }
    } catch { /* ignore non-json */ }
  }, [set])

  const connect = useCallback(async () => {
    set({ phase: 'connecting' })
    try {
      const data = await api.getLiveStreamToken(slug)
      const lk = await import('livekit-client')
      const room = new lk.Room({
        adaptiveStream: true,
        dynacast: true,
        videoCaptureDefaults: {
          resolution: lk.VideoPresets.h720.resolution,
        },
        audioCaptureDefaults: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      })
      roomRef.current = room

      const hostId = data.is_host ? undefined : undefined // determined at sync
      const events = lk.RoomEvent
      room.on(events.ParticipantConnected, () => syncParticipants(room))
      room.on(events.ParticipantDisconnected, () => syncParticipants(room))
      room.on(events.TrackSubscribed, () => { syncParticipants(room); attachRemoteTracks(room) })
      room.on(events.TrackUnsubscribed, () => syncParticipants(room))
      room.on(events.TrackMuted, () => syncParticipants(room))
      room.on(events.TrackUnmuted, () => syncParticipants(room))
      room.on(events.LocalTrackPublished, () => { syncParticipants(room); attachLocalVideo(room) })
      room.on(events.DataReceived, handleDataMessage)
      room.on(events.Disconnected, () => {
        set({ phase: 'idle', participants: [], viewerCount: 0 })
      })

      await room.connect(data.url, data.token)
      if (data.is_host) {
        try {
          await room.localParticipant.setMicrophoneEnabled(true)
        } catch (err: any) {
          if (err?.name === 'NotAllowedError') {
            toast.error('Нет доступа к микрофону — разрешите в настройках браузера')
          }
          set({ audioOn: false })
        }
      }
      syncParticipants(room)
      set({
        phase: 'live', isHost: data.is_host,
        sessionId: data.session_id,
      })

      // Periodically update viewer count on server (host only)
      if (data.is_host) {
        viewerTimerRef.current = setInterval(() => {
          const count = (roomRef.current?.remoteParticipants?.size ?? 0) + 1
          api.updateLiveViewerCount(slug, count).catch(() => {})
        }, 10_000)
      }
    } catch (err: any) {
      set({ phase: 'idle' })
      toast.error(err?.message || 'Failed to connect')
    }
  }, [slug, set, syncParticipants, attachLocalVideo, attachRemoteTracks, handleDataMessage])

  const disconnect = useCallback(async () => {
    if (viewerTimerRef.current) clearInterval(viewerTimerRef.current)
    if (roomRef.current) {
      await roomRef.current.disconnect()
      roomRef.current = null
    }
    set({ ...INITIAL_STATE })
  }, [set])

  const handlePermissionError = useCallback((err: any, kind: 'mic' | 'cam' | 'screen') => {
    if (err?.name === 'NotAllowedError') {
      const msgs = { mic: 'Нет доступа к микрофону', cam: 'Нет доступа к камере', screen: 'Доступ к экрану отклонён' }
      toast.error(msgs[kind])
    } else {
      toast.error(err?.message || 'Ошибка устройства')
    }
  }, [])

  const toggleAudio = useCallback(async () => {
    const room = roomRef.current
    if (!room) return
    const next = !state.audioOn
    try {
      await room.localParticipant.setMicrophoneEnabled(next)
      set({ audioOn: next })
      syncParticipants(room)
    } catch (err) { handlePermissionError(err, 'mic') }
  }, [state.audioOn, set, syncParticipants, handlePermissionError])

  const toggleVideo = useCallback(async () => {
    const room = roomRef.current
    if (!room) return
    const next = !state.videoOn
    try {
      await room.localParticipant.setCameraEnabled(next)
      set({ videoOn: next })
      if (next) setTimeout(() => attachLocalVideo(room), 300)
      syncParticipants(room)
    } catch (err) { handlePermissionError(err, 'cam') }
  }, [state.videoOn, set, syncParticipants, attachLocalVideo, handlePermissionError])

  const toggleScreenShare = useCallback(async () => {
    const room = roomRef.current
    if (!room) return
    const next = !state.screenSharing
    try {
      await room.localParticipant.setScreenShareEnabled(next)
      set({ screenSharing: next })
    } catch (err) { handlePermissionError(err, 'screen') }
  }, [state.screenSharing, set, handlePermissionError])

  const sendChat = useCallback((text: string, userName: string) => {
    if (!text.trim() || !roomRef.current) return
    const msg: ChatMsg = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: userName, text: text.trim(),
      time: new Date().toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' }),
    }
    const enc = new TextEncoder()
    roomRef.current.localParticipant.publishData(
      enc.encode(JSON.stringify({ type: 'chat', ...msg })),
      { reliable: true },
    )
    setState(s => ({ ...s, chatMessages: [...s.chatMessages, msg], chatText: '' }))
  }, [])

  const sendReaction = useCallback((emoji: string) => {
    if (!roomRef.current) return
    const enc = new TextEncoder()
    roomRef.current.localParticipant.publishData(
      enc.encode(JSON.stringify({ type: 'reaction', emoji })),
      { reliable: true },
    )
    // Also show locally
    const id = `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    setState(s => ({ ...s, reactions: [...s.reactions, { id, emoji }] }))
    setTimeout(() => {
      setState(s => ({ ...s, reactions: s.reactions.filter(r => r.id !== id) }))
    }, 2500)
  }, [])

  const raiseHand = useCallback((userId: string, userName: string) => {
    if (!roomRef.current) return
    const enc = new TextEncoder()
    roomRef.current.localParticipant.publishData(
      enc.encode(JSON.stringify({ type: 'raise_hand', userId, userName })),
      { reliable: true },
    )
  }, [])

  const lowerHand = useCallback((userId: string) => {
    if (!roomRef.current) return
    const enc = new TextEncoder()
    roomRef.current.localParticipant.publishData(
      enc.encode(JSON.stringify({ type: 'lower_hand', userId })),
      { reliable: true },
    )
    setState(s => ({
      ...s, raisedHands: s.raisedHands.filter(h => h.userId !== userId),
    }))
  }, [])

  const pinMessage = useCallback((msg: ChatMsg) => {
    if (!roomRef.current) return
    const enc = new TextEncoder()
    roomRef.current.localParticipant.publishData(
      enc.encode(JSON.stringify({ type: 'pin', ...msg })),
      { reliable: true },
    )
    set({ pinnedMessage: msg })
  }, [set])

  const setSlowMode = useCallback((interval: number) => {
    if (!roomRef.current) return
    const enc = new TextEncoder()
    roomRef.current.localParticipant.publishData(
      enc.encode(JSON.stringify({ type: 'slow_mode', interval })),
      { reliable: true },
    )
    set({ slowMode: interval })
  }, [set])

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      if (viewerTimerRef.current) clearInterval(viewerTimerRef.current)
      if (roomRef.current) roomRef.current.disconnect()
    }
  }, [])

  const reattachVideo = useCallback(() => {
    const room = roomRef.current
    if (!room) return
    attachLocalVideo(room)
    attachRemoteTracks(room)
  }, [attachLocalVideo, attachRemoteTracks])

  return {
    state, set,
    localVideoRef: localVideoCallback,
    remoteVideoRef: remoteVideoCallback,
    connect, disconnect, reattachVideo,
    toggleAudio, toggleVideo, toggleScreenShare,
    sendChat, sendReaction, raiseHand, lowerHand,
    pinMessage, setSlowMode,
  }
}
