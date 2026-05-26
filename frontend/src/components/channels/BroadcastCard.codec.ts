const BROADCAST_PREFIX = '__BROADCAST__'

export interface BroadcastCardData {
  id: number
  title: string
  scheduled_at: string
}

export function decodeBroadcast(text: string): BroadcastCardData | null {
  if (!text.startsWith(BROADCAST_PREFIX)) return null
  try {
    return JSON.parse(text.slice(BROADCAST_PREFIX.length)) as BroadcastCardData
  } catch {
    return null
  }
}

export const OPEN_BROADCAST_EVENT = 'trajectory:open-broadcast'
