/**
 * In-memory cache for channels, DM conversations, and messages.
 * Survives route changes (Zustand store without persist).
 * Data is fetched once, then updated via WS events.
 */
import { create } from 'zustand'
import { api } from './api'
import type { ChannelInfo, ChannelMessageData, DMConversation, DMMessage } from './api'
import {
  persistChannels, persistConversations,
  persistChannelMessages, persistDMMessages,
  hydrateFromIndexedDB, isCacheStale, touchCacheTimestamp,
} from './chatDbSync'

interface ChatCacheState {
  // Channels
  channels: ChannelInfo[]
  channelsLoaded: boolean
  setChannels: (chs: ChannelInfo[]) => void
  updateChannel: (slug: string, patch: Partial<ChannelInfo>) => void

  // Channel messages keyed by slug
  channelMessages: Record<string, ChannelMessageData[]>
  channelHasMore: Record<string, boolean>
  setChannelMessages: (slug: string, msgs: ChannelMessageData[]) => void
  appendChannelMessages: (slug: string, msgs: ChannelMessageData[]) => void
  prependChannelMessages: (slug: string, msgs: ChannelMessageData[]) => void
  updateChannelMessage: (slug: string, updater: (msgs: ChannelMessageData[]) => ChannelMessageData[]) => void
  setChannelHasMore: (slug: string, v: boolean) => void

  // DM conversations
  conversations: DMConversation[]
  convsLoaded: boolean
  setConversations: (convs: DMConversation[]) => void
  updateConversation: (userId: string, patch: Partial<DMConversation>) => void
  upsertConversation: (conv: DMConversation) => void

  // DM messages keyed by userId
  dmMessages: Record<string, DMMessage[]>
  dmHasMore: Record<string, boolean>
  setDMMessages: (userId: string, msgs: DMMessage[]) => void
  appendDMMessages: (userId: string, msgs: DMMessage[]) => void
  prependDMMessages: (userId: string, msgs: DMMessage[]) => void
  updateDMMessage: (userId: string, updater: (msgs: DMMessage[]) => DMMessage[]) => void
  setDMHasMore: (userId: string, v: boolean) => void
}

export const useChatCache = create<ChatCacheState>((set, get) => ({
  // Channels
  channels: [],
  channelsLoaded: false,
  setChannels: (chs) => {
    set({ channels: chs, channelsLoaded: true })
    persistChannels(chs)
  },
  updateChannel: (slug, patch) => set((s) => ({
    channels: s.channels.map((ch) => ch.slug === slug ? { ...ch, ...patch } : ch),
  })),

  // Channel messages
  channelMessages: {},
  channelHasMore: {},
  setChannelMessages: (slug, msgs) => {
    set((s) => ({ channelMessages: { ...s.channelMessages, [slug]: msgs } }))
    persistChannelMessages(slug, msgs)
  },
  appendChannelMessages: (slug, msgs) => set((s) => {
    const existing = s.channelMessages[slug] || []
    const ids = new Set(existing.map((m) => m.id))
    const fresh = msgs.filter((m) => !ids.has(m.id))
    if (fresh.length) persistChannelMessages(slug, fresh)
    return { channelMessages: { ...s.channelMessages, [slug]: [...existing, ...fresh] } }
  }),
  prependChannelMessages: (slug, msgs) => set((s) => {
    const existing = s.channelMessages[slug] || []
    const ids = new Set(existing.map((m) => m.id))
    const fresh = msgs.filter((m) => !ids.has(m.id))
    if (fresh.length) persistChannelMessages(slug, fresh)
    return { channelMessages: { ...s.channelMessages, [slug]: [...fresh, ...existing] } }
  }),
  updateChannelMessage: (slug, updater) => {
    set((s) => ({
      channelMessages: { ...s.channelMessages, [slug]: updater(s.channelMessages[slug] || []) },
    }))
    const updated = get().channelMessages[slug]
    if (updated) persistChannelMessages(slug, updated)
  },
  setChannelHasMore: (slug, v) => set((s) => ({
    channelHasMore: { ...s.channelHasMore, [slug]: v },
  })),

  // DM conversations
  conversations: [],
  convsLoaded: false,
  setConversations: (convs) => {
    set({ conversations: convs, convsLoaded: true })
    persistConversations(convs)
  },
  updateConversation: (userId, patch) => set((s) => ({
    conversations: s.conversations.map((c) => c.user_id === userId ? { ...c, ...patch } : c),
  })),
  upsertConversation: (conv) => {
    set((s) => {
      const exists = s.conversations.find((c) => c.user_id === conv.user_id)
      if (exists) {
        return { conversations: s.conversations.map((c) => c.user_id === conv.user_id ? { ...c, ...conv } : c) }
      }
      return { conversations: [conv, ...s.conversations] }
    })
    persistConversations(get().conversations)
  },

  // DM messages
  dmMessages: {},
  dmHasMore: {},
  setDMMessages: (userId, msgs) => {
    set((s) => ({ dmMessages: { ...s.dmMessages, [userId]: msgs } }))
    persistDMMessages(userId, msgs)
  },
  appendDMMessages: (userId, msgs) => set((s) => {
    const existing = s.dmMessages[userId] || []
    const ids = new Set(existing.map((m) => m.id))
    const fresh = msgs.filter((m) => !ids.has(m.id))
    if (fresh.length) persistDMMessages(userId, fresh)
    return { dmMessages: { ...s.dmMessages, [userId]: [...existing, ...fresh] } }
  }),
  prependDMMessages: (userId, msgs) => set((s) => {
    const existing = s.dmMessages[userId] || []
    const ids = new Set(existing.map((m) => m.id))
    const fresh = msgs.filter((m) => !ids.has(m.id))
    if (fresh.length) persistDMMessages(userId, fresh)
    return { dmMessages: { ...s.dmMessages, [userId]: [...fresh, ...existing] } }
  }),
  updateDMMessage: (userId, updater) => {
    set((s) => ({
      dmMessages: { ...s.dmMessages, [userId]: updater(s.dmMessages[userId] || []) },
    }))
    const updated = get().dmMessages[userId]
    if (updated) persistDMMessages(userId, updated)
  },
  setDMHasMore: (userId, v) => set((s) => ({
    dmHasMore: { ...s.dmHasMore, [userId]: v },
  })),
}))

/** Preload channels, conversations, and recent messages in background.
 *  1. Hydrate from IndexedDB (instant UI)
 *  2. If cache is fresh (<60s), skip server fetch
 *  3. Otherwise fetch from server (background sync) */
export async function preloadChatData() {
  // Step 1: hydrate from IndexedDB → instant UI
  const hydrated = await hydrateFromIndexedDB()
  const initial = useChatCache.getState()
  if (hydrated.channels.length) initial.setChannels(hydrated.channels)
  if (hydrated.conversations.length) initial.setConversations(hydrated.conversations)
  hydrated.channelMessages.forEach(({ slug, msgs, hasMore }) => {
    initial.setChannelMessages(slug, msgs)
    initial.setChannelHasMore(slug, hasMore)
  })
  hydrated.dmMessages.forEach(({ userId, msgs, hasMore }) => {
    initial.setDMMessages(userId, msgs)
    initial.setDMHasMore(userId, hasMore)
  })

  // Step 2: if data was synced recently, skip API calls
  const stale = await isCacheStale('lastSync', 60_000)
  const cache = useChatCache.getState()
  if (!stale && cache.channelsLoaded && cache.convsLoaded) return

  // Step 3: fetch fresh data from server
  const [channels, conversations] = await Promise.all([
    api.getChannels().catch(() => null),
    api.getDMConversations().catch(() => null),
  ])
  if (channels) cache.setChannels(channels)
  if (conversations) cache.setConversations(conversations)

  // Preload messages for first 3 channels + first 3 DM conversations
  const chSlugs = (channels || cache.channels).slice(0, 3).map(c => c.slug)
  const dmUserIds = (conversations || cache.conversations).slice(0, 3).map(c => c.user_id)
  const msgTasks = [
    ...chSlugs.map(slug =>
      api.getChannelMessages(slug).then(msgs => {
        useChatCache.getState().setChannelMessages(slug, msgs)
        useChatCache.getState().setChannelHasMore(slug, msgs.length >= 50)
      }).catch(() => {})
    ),
    ...dmUserIds.map(userId =>
      api.getDMMessages(userId).then(msgs => {
        useChatCache.getState().setDMMessages(userId, msgs)
        useChatCache.getState().setDMHasMore(userId, msgs.length >= 50)
      }).catch(() => {})
    ),
  ]
  await Promise.all(msgTasks)
  touchCacheTimestamp('lastSync')
}
