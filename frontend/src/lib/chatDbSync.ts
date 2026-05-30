/**
 * Persistence layer between Zustand (RAM) and Dexie (IndexedDB).
 * Write-through: every Zustand mutation triggers a fire-and-forget IDB write.
 * Hydration: on app start, IDB → Zustand so the UI renders instantly.
 */
import { chatDb } from './chatDb'
import type { StoredChannelMessage, StoredDMMessage } from './chatDb'
import type { ChannelInfo, ChannelMessageData, DMConversation, DMMessage } from './api'

const MAX_MESSAGES_PER_KEY = 500

export interface HydratedChatData {
  channels: ChannelInfo[]
  conversations: DMConversation[]
  channelMessages: { slug: string; msgs: ChannelMessageData[]; hasMore: boolean }[]
  dmMessages: { userId: string; msgs: DMMessage[]; hasMore: boolean }[]
}

// ─── Transient field stripping ──────────────────────────────────

function toStoredChannelMsg(slug: string, m: ChannelMessageData): StoredChannelMessage {
  return {
    id: m.id,
    channelSlug: slug,
    channel_id: m.channel_id,
    sender_id: m.sender_id,
    sender_name: m.sender_name,
    sender_avatar: m.sender_avatar,
    text: m.text,
    message_type: m.message_type,
    file_url: m.file_url,
    file_name: m.file_name,
    file_size: m.file_size,
    file_content_type: m.file_content_type,
    duration: m.duration,
    waveform_data: m.waveform_data,
    thumbnail_url: m.thumbnail_url,
    transcription: m.transcription,
    reply_to_id: m.reply_to_id,
    reply_preview: m.reply_preview,
    reactions: m.reactions,
    is_mine: m.is_mine,
    created_at: m.created_at,
  }
}

function toStoredDMMsg(userId: string, m: DMMessage): StoredDMMessage {
  return {
    id: m.id,
    dmUserId: userId,
    conversation_id: m.conversation_id,
    sender_id: m.sender_id,
    sender_name: m.sender_name,
    sender_avatar: m.sender_avatar,
    text: m.text,
    message_type: m.message_type,
    file_url: m.file_url,
    file_name: m.file_name,
    file_size: m.file_size,
    file_content_type: m.file_content_type,
    duration: m.duration,
    waveform_data: m.waveform_data,
    thumbnail_url: m.thumbnail_url,
    is_read: m.is_read,
    is_mine: m.is_mine,
    reply_to_id: m.reply_to_id,
    reply_preview: m.reply_preview,
    transcription: m.transcription,
    reactions: m.reactions,
    created_at: m.created_at,
  }
}

// ─── Write-through persist functions (fire-and-forget) ──────────

export function persistChannels(channels: ChannelInfo[]) {
  chatDb.channels.bulkPut(channels).catch(() => {})
}

export function persistConversations(convs: DMConversation[]) {
  chatDb.conversations.bulkPut(convs).catch(() => {})
}

export function persistChannelMessages(slug: string, msgs: ChannelMessageData[]) {
  const valid = msgs.filter((m) => m.id > 0)
  if (!valid.length) return
  const stored = valid.map((m) => toStoredChannelMsg(slug, m))
  chatDb.channelMessages.bulkPut(stored).then(() => trimChannelMessages(slug)).catch(() => {})
}

export function persistDMMessages(userId: string, msgs: DMMessage[]) {
  const valid = msgs.filter((m) => m.id > 0)
  if (!valid.length) return
  const stored = valid.map((m) => toStoredDMMsg(userId, m))
  chatDb.dmMessages.bulkPut(stored).then(() => trimDMMessages(userId)).catch(() => {})
}

// ─── Single-message delete ──────────────────────────────────────

export function deleteChannelMessage(id: number) {
  chatDb.channelMessages.delete(id).catch(() => {})
}

export function deleteDMMessage(id: number) {
  chatDb.dmMessages.delete(id).catch(() => {})
}

export function deleteDMConversation(userId: string) {
  chatDb.dmMessages.where('dmUserId').equals(userId).delete().catch(() => {})
  chatDb.conversations.where('userId').equals(userId).delete().catch(() => {})
}

// ─── Trimming (keep newest MAX_MESSAGES_PER_KEY) ────────────────

async function trimChannelMessages(slug: string) {
  const count = await chatDb.channelMessages.where('channelSlug').equals(slug).count()
  if (count <= MAX_MESSAGES_PER_KEY) return
  const excess = count - MAX_MESSAGES_PER_KEY
  const oldest = await chatDb.channelMessages
    .where('[channelSlug+id]')
    .between([slug, Dexie.minKey], [slug, Dexie.maxKey])
    .limit(excess)
    .primaryKeys()
  await chatDb.channelMessages.bulkDelete(oldest)
}

async function trimDMMessages(userId: string) {
  const count = await chatDb.dmMessages.where('dmUserId').equals(userId).count()
  if (count <= MAX_MESSAGES_PER_KEY) return
  const excess = count - MAX_MESSAGES_PER_KEY
  const oldest = await chatDb.dmMessages
    .where('[dmUserId+id]')
    .between([userId, Dexie.minKey], [userId, Dexie.maxKey])
    .limit(excess)
    .primaryKeys()
  await chatDb.dmMessages.bulkDelete(oldest)
}

// Need Dexie for minKey/maxKey
import Dexie from 'dexie'

// ─── Cache staleness check ──────────────────────────────────────

export async function isCacheStale(key: string, maxAgeMs: number): Promise<boolean> {
  const row = await chatDb.meta.get(key).catch(() => null)
  if (!row) return true
  return Date.now() - Number(row.value) > maxAgeMs
}

export function touchCacheTimestamp(key: string) {
  chatDb.meta.put({ key, value: String(Date.now()) }).catch(() => {})
}

// ─── Hydration: IDB → Zustand ───────────────────────────────────

export async function hydrateFromIndexedDB(): Promise<HydratedChatData> {
  const empty: HydratedChatData = { channels: [], conversations: [], channelMessages: [], dmMessages: [] }

  try {
    // Load channels & conversations in parallel
    const [channels, conversations] = await Promise.all([
      chatDb.channels.toArray(),
      chatDb.conversations.toArray(),
    ])

    // Load messages for top-5 channels and top-5 conversations
    const topChannels = channels.slice(0, 5)
    const topConvs = conversations.slice(0, 5)

    const channelMessages: HydratedChatData['channelMessages'] = []
    const dmMessages: HydratedChatData['dmMessages'] = []

    const msgTasks = [
      ...topChannels.map(async (ch) => {
        const msgs = await chatDb.channelMessages
          .where('[channelSlug+id]')
          .between([ch.slug, Dexie.minKey], [ch.slug, Dexie.maxKey])
          .reverse()
          .limit(50)
          .toArray()
        if (msgs.length) {
          // Reverse back to chronological order
          msgs.reverse()
          channelMessages.push({ slug: ch.slug, msgs: msgs as unknown as ChannelMessageData[], hasMore: msgs.length >= 50 })
        }
      }),
      ...topConvs.map(async (conv) => {
        const msgs = await chatDb.dmMessages
          .where('[dmUserId+id]')
          .between([conv.user_id, Dexie.minKey], [conv.user_id, Dexie.maxKey])
          .reverse()
          .limit(50)
          .toArray()
        if (msgs.length) {
          msgs.reverse()
          dmMessages.push({ userId: conv.user_id, msgs: msgs as unknown as DMMessage[], hasMore: msgs.length >= 50 })
        }
      }),
    ]

    await Promise.all(msgTasks)
    return { channels, conversations, channelMessages, dmMessages }
  } catch {
    // IndexedDB may be unavailable (private browsing, etc.) — silently continue
    return empty
  }
}

// ─── Full wipe on logout ────────────────────────────────────────

export async function clearChatDb() {
  try {
    await Promise.all([
      chatDb.channels.clear(),
      chatDb.conversations.clear(),
      chatDb.channelMessages.clear(),
      chatDb.dmMessages.clear(),
      chatDb.meta.clear(),
    ])
  } catch {
    // Ignore — DB might already be gone
  }
}
