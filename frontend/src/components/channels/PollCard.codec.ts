const POLL_PREFIX = '__POLL__'

export interface PollData {
  question: string
  options: string[]
  multiple: boolean
  quiz: boolean
  correctIndex?: number
}

export function encodePoll(data: PollData): string {
  return POLL_PREFIX + JSON.stringify(data)
}

export function decodePoll(text: string): PollData | null {
  if (!text.startsWith(POLL_PREFIX)) return null
  try {
    return JSON.parse(text.slice(POLL_PREFIX.length)) as PollData
  } catch {
    return null
  }
}
