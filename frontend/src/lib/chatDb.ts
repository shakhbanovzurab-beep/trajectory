/**
 * Dexie (IndexedDB) database schema for persistent chat cache.
 * Stores channels, conversations, and messages locally so the UI
 * can render instantly on page load without waiting for the server.
 */
import Dexie, { type Table } from 'dexie'
import type { ChannelInfo, DMConversation } from './api'

/** Channel message stored in IndexedDB (no transient client fields). */
export interface StoredChannelMessage {
  id: number
  channelSlug: string
  channel_id: number
  sender_id: string
  sender_name: string
  sender_avatar: string | null
  text: string | null
  message_type: string
  file_url: string | null
  file_name: string | null
  file_size: number | null
  file_content_type: string | null
  duration: number | null
  waveform_data: number[] | null
  thumbnail_url: string | null
  transcription: string | null
  reply_to_id: number | null
  reply_preview: string | null
  reactions: { emoji: string; count: number; reacted: boolean }[]
  is_mine: boolean
  created_at: string | null
}

/** DM message stored in IndexedDB (no transient client fields). */
export interface StoredDMMessage {
  id: number
  dmUserId: string
  conversation_id: number
  sender_id: string
  sender_name: string
  sender_avatar: string | null
  text: string | null
  message_type: string
  file_url: string | null
  file_name: string | null
  file_size: number | null
  file_content_type: string | null
  duration: number | null
  waveform_data: number[] | null
  thumbnail_url: string | null
  is_read: boolean
  is_mine: boolean
  reply_to_id: number | null
  reply_preview: string | null
  transcription: string | null
  reactions: { emoji: string; count: number; reacted: boolean }[]
  created_at: string | null
}

interface CacheMeta {
  key: string
  value: string
}

class ChatDatabase extends Dexie {
  channels!: Table<ChannelInfo, number>
  conversations!: Table<DMConversation, number>
  channelMessages!: Table<StoredChannelMessage, number>
  dmMessages!: Table<StoredDMMessage, number>
  meta!: Table<CacheMeta, string>

  constructor() {
    super('trajectory-chat')
    this.version(1).stores({
      channels: 'id, slug',
      conversations: 'id, userId',
      channelMessages: 'id, channelSlug, [channelSlug+id]',
      dmMessages: 'id, dmUserId, [dmUserId+id]',
      meta: 'key',
    })
  }
}

export const chatDb = new ChatDatabase()
