import { useEffect, useRef, useCallback } from 'react'
import { create } from 'zustand'
import { playMessageSound, playInvitationSound, playDMSound } from './sounds'
import { useAppStore } from './store'

export interface WsMessage {
  type: 'new_message' | 'invitation_update' | 'messages_read' | 'new_invitation' | 'pong'
    | 'new_channel_message' | 'channel_reaction' | 'channel_message_deleted' | 'channel_message_edited'
    | 'new_dm' | 'dm_deleted' | 'dm_reaction' | 'dm_conversation_deleted'
    | 'broadcast_live_started' | 'broadcast_live_ended'
    | 'shop_order_update' | 'side_job_notification'
  text?: string
  invitation_id?: number
  status?: string
  candidate_name?: string
  employer_name?: string
  company_name?: string
  vacancy_title?: string
  initiated_by?: string
  channel_slug?: string
  message_id?: number
  reactions?: { emoji: string; count: number }[]
  message?: {
    id: number
    sender_id: string
    sender_name: string
    text: string
    is_read: boolean
    is_mine: boolean
    created_at: string | null
  }
  channel_message?: any
  conversation_user_id?: string
  order_id?: string
  order_status?: string
  order_number?: string
  mentions?: string[]
}

// Global notification counter store — drives badge in sidebars
interface WsNotifState {
  unreadInvitations: number
  unreadMessages: number
  unreadChannels: Record<string, number>
  unreadDMs: Record<string, number>
  totalUnreadDMs: number
  unreadShop: number
  unreadSideJobs: number
  channelMentions: Record<string, number>
  increment: (type: 'invitations' | 'messages') => void
  reset: (type: 'invitations' | 'messages') => void
  setInvitationsUnread: (n: number) => void
  setMessagesUnread: (n: number) => void
  incrementChannel: (slug: string) => void
  resetChannel: (slug: string) => void
  setChannelUnread: (counts: Record<string, number>) => void
  incrementDM: (userId: string) => void
  resetDM: (userId: string) => void
  setDMUnread: (counts: Record<string, number>) => void
  setUnreadShop: (n: number) => void
  incrementShop: () => void
  resetShop: () => void
  setSideJobsUnread: (n: number) => void
  incrementSideJobs: () => void
  resetSideJobs: () => void
  incrementChannelMention: (slug: string) => void
  resetChannelMention: (slug: string) => void
}

export const useWsNotifStore = create<WsNotifState>((set) => ({
  unreadInvitations: 0,
  unreadMessages: 0,
  unreadChannels: {},
  unreadDMs: {},
  totalUnreadDMs: 0,
  unreadShop: 0,
  unreadSideJobs: 0,
  channelMentions: {},
  increment: (type) =>
    set((s) => type === 'invitations'
      ? { unreadInvitations: s.unreadInvitations + 1 }
      : { unreadMessages: s.unreadMessages + 1 }),
  reset: (type) =>
    set(type === 'invitations' ? { unreadInvitations: 0 } : { unreadMessages: 0 }),
  setInvitationsUnread: (n) => set({ unreadInvitations: n }),
  setMessagesUnread: (n) => set({ unreadMessages: n }),
  incrementChannel: (slug) =>
    set((s) => ({
      unreadChannels: { ...s.unreadChannels, [slug]: (s.unreadChannels[slug] || 0) + 1 },
    })),
  resetChannel: (slug) =>
    set((s) => {
      const next = { ...s.unreadChannels }
      delete next[slug]
      return { unreadChannels: next }
    }),
  setChannelUnread: (counts) => set({ unreadChannels: counts }),
  incrementDM: (userId) =>
    set((s) => {
      const next = { ...s.unreadDMs, [userId]: (s.unreadDMs[userId] || 0) + 1 }
      return { unreadDMs: next, totalUnreadDMs: Object.values(next).reduce((a, b) => a + b, 0) }
    }),
  resetDM: (userId) =>
    set((s) => {
      const next = { ...s.unreadDMs }
      delete next[userId]
      return { unreadDMs: next, totalUnreadDMs: Object.values(next).reduce((a, b) => a + b, 0) }
    }),
  setDMUnread: (counts) =>
    set({ unreadDMs: counts, totalUnreadDMs: Object.values(counts).reduce((a, b) => a + b, 0) }),
  setUnreadShop: (n) => set({ unreadShop: n }),
  incrementShop: () => set((s) => ({ unreadShop: s.unreadShop + 1 })),
  resetShop: () => set({ unreadShop: 0 }),
  setSideJobsUnread: (n) => set({ unreadSideJobs: n }),
  incrementSideJobs: () => set((s) => ({ unreadSideJobs: s.unreadSideJobs + 1 })),
  resetSideJobs: () => set({ unreadSideJobs: 0 }),
  incrementChannelMention: (slug) =>
    set((s) => ({
      channelMentions: { ...s.channelMentions, [slug]: (s.channelMentions[slug] || 0) + 1 },
    })),
  resetChannelMention: (slug) =>
    set((s) => {
      const next = { ...s.channelMentions }
      delete next[slug]
      return { channelMentions: next }
    }),
}))

type WsHandler = (msg: WsMessage) => void

let globalWs: WebSocket | null = null
let globalToken: string | null = null
const handlers = new Set<WsHandler>()
let reconnectTimer: ReturnType<typeof setTimeout> | null = null
let pingTimer: ReturnType<typeof setInterval> | null = null
let activeInvitationId: number | null = null
let activeChannelSlug: string | null = null
let activeDMUserId: string | null = null
let globalAlive = false // keeps WS alive even during React strict-mode unmounts
let cleanupTimer: ReturnType<typeof setTimeout> | null = null
let consecutiveFailures = 0
const MAX_CONSECUTIVE_FAILURES = 5

function getWsUrl(): string {
  const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:'
  return `${proto}//${window.location.host}/api/ws/chat`
}

function connect(token: string) {
  if (globalWs && globalWs.readyState <= WebSocket.OPEN) return

  globalToken = token
  const ws = new WebSocket(getWsUrl())

  ws.onopen = () => {
    // Send token as first message instead of subprotocol (security)
    ws.send(JSON.stringify({ type: 'auth', token }))
    console.log('[WS] connected')
    consecutiveFailures = 0
    if (pingTimer) clearInterval(pingTimer)
    pingTimer = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) {
        ws.send(JSON.stringify({ type: 'ping' }))
      }
    }, 30000)
  }

  ws.onmessage = (event) => {
    try {
      const data: WsMessage = JSON.parse(event.data)
      if (data.type === 'pong') return

      const store = useWsNotifStore.getState()

      if (data.type === 'new_message' && data.message && !data.message.is_mine) {
        if (data.invitation_id !== activeInvitationId) {
          store.increment('messages')
        }
        playMessageSound()
      }

      if (data.type === 'new_invitation') {
        store.increment('invitations')
        playInvitationSound()
      }

      if (data.type === 'new_channel_message' && data.channel_slug) {
        const msg = (data as any).message
        if (msg && !msg.is_mine) {
          if (data.channel_slug !== activeChannelSlug) {
            store.incrementChannel(data.channel_slug)
          }
          const myId = useAppStore.getState().user?.id
          if (myId && data.mentions?.includes(myId) && data.channel_slug !== activeChannelSlug) {
            store.incrementChannelMention(data.channel_slug)
          }
          playMessageSound()
        }
      }

      if (data.type === 'new_dm' && data.conversation_user_id) {
        const msg = (data as any).message
        if (msg && !msg.is_mine) {
          if (data.conversation_user_id !== activeDMUserId) {
            store.incrementDM(data.conversation_user_id)
          }
          playDMSound()
        }
      }

      if (data.type === 'shop_order_update') {
        store.incrementShop()
      }

      if (data.type === 'side_job_notification') {
        store.incrementSideJobs()
        playInvitationSound()
      }

      handlers.forEach((h) => h(data))
    } catch { /* ignore malformed */ }
  }

  ws.onclose = (e) => {
    console.log('[WS] closed, code:', e.code, 'reason:', e.reason)
    globalWs = null
    if (pingTimer) { clearInterval(pingTimer); pingTimer = null }
    // Reconnect if anyone still wants the connection
    if (globalAlive && globalToken) {
      consecutiveFailures++
      if (consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
        // Pause reconnecting, but do NOT clear the session: a dropped WS is a
        // connectivity issue, not an auth failure (access tokens live for days).
        // Real 401s are handled by the authFetch refresh flow on API calls.
        // Reconnect resumes on the next focus/online event (see below).
        console.warn('[WS] too many consecutive failures, pausing reconnect until focus/online')
        return
      }
      const delay = Math.min(3000 * Math.pow(1.5, consecutiveFailures - 1), 30000)
      reconnectTimer = setTimeout(() => connect(globalToken!), delay)
    }
  }

  ws.onerror = (e) => {
    console.error('[WS] error', e)
    ws.close()
  }

  globalWs = ws
}

function disconnect() {
  if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null }
  if (pingTimer) { clearInterval(pingTimer); pingTimer = null }
  if (globalWs) {
    globalWs.close()
    globalWs = null
  }
  globalToken = null
}

export function wsSend(data: Record<string, unknown>) {
  if (globalWs && globalWs.readyState === WebSocket.OPEN) {
    globalWs.send(JSON.stringify(data))
  }
}

export function setActiveChatInvitation(id: number | null) {
  activeInvitationId = id
}

export function setActiveChannel(slug: string | null) {
  activeChannelSlug = slug
}

export function setActiveDMUser(userId: string | null) {
  activeDMUserId = userId
}

export function useWs(handler: WsHandler) {
  const handlerRef = useRef(handler)
  handlerRef.current = handler

  const stableHandler = useCallback((msg: WsMessage) => {
    handlerRef.current(msg)
  }, [])

  useEffect(() => {
    const token = localStorage.getItem('auth_token')
    if (!token) return

    handlers.add(stableHandler)
    connect(token)

    return () => {
      handlers.delete(stableHandler)
    }
  }, [stableHandler])
}

/**
 * Keep WebSocket alive for the entire app lifecycle.
 * Call once in root Layout component.
 * Does NOT disconnect on React strict-mode unmount/remount.
 */
export function useGlobalWs() {
  useEffect(() => {
    const token = localStorage.getItem('auth_token')
    if (!token) return

    if (cleanupTimer) { clearTimeout(cleanupTimer); cleanupTimer = null }
    globalAlive = true
    connect(token)

    // Reconnect immediately when app returns to foreground (mobile tab resume)
    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible' && globalAlive && globalToken) {
        // If WS is dead or closing, reconnect immediately
        if (!globalWs || globalWs.readyState >= WebSocket.CLOSING) {
          if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null }
          consecutiveFailures = 0
          connect(globalToken)
        }
      }
    }
    document.addEventListener('visibilitychange', onVisibilityChange)

    // Also handle network recovery
    const onOnline = () => {
      if (globalAlive && globalToken && (!globalWs || globalWs.readyState >= WebSocket.CLOSING)) {
        if (reconnectTimer) { clearTimeout(reconnectTimer); reconnectTimer = null }
        consecutiveFailures = 0
        connect(globalToken)
      }
    }
    window.addEventListener('online', onOnline)

    // In strict mode, React calls cleanup then re-runs the effect.
    // We delay actual disconnect so the re-mount can cancel it.
    return () => {
      globalAlive = false
      document.removeEventListener('visibilitychange', onVisibilityChange)
      window.removeEventListener('online', onOnline)
      cleanupTimer = setTimeout(() => {
        if (!globalAlive) {
          disconnect()
        }
      }, 200)
    }
  }, [])
}
