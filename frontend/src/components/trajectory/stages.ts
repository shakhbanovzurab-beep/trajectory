// Canonical stages of a construction-trajectory roadmap (left → right pipeline).

export const STAGE_KEYS = [
  'base',
  'profile',
  'tools',
  'practice',
  'spec',
  'portfolio',
] as const

export type StageKey = (typeof STAGE_KEYS)[number]

export const STAGE_LABELS: Record<StageKey, string> = {
  base: 'База',
  profile: 'Профиль',
  tools: 'Инструменты',
  practice: 'Практика',
  spec: 'Специализация',
  portfolio: 'Портфолио',
}

export const STAGE_COLORS: Record<StageKey, string> = {
  base: '#3b82f6',
  profile: '#8b5cf6',
  tools: '#0ea5e9',
  practice: '#10b981',
  spec: '#f59e0b',
  portfolio: '#ef4444',
}

// Columns spread along X so the graph reads as a base → portfolio pipeline.
export const STAGE_CENTERS: Record<StageKey, { x: number; y: number }> = {
  base: { x: -500, y: 0 },
  profile: { x: -300, y: 0 },
  tools: { x: -100, y: 0 },
  practice: { x: 100, y: 0 },
  spec: { x: 300, y: 0 },
  portfolio: { x: 500, y: 0 },
}

const STAGE_MATCHERS: [string, StageKey][] = [
  ['баз', 'base'],
  ['профил', 'profile'],
  ['инструм', 'tools'],
  ['практ', 'practice'],
  ['специал', 'spec'],
  ['портфол', 'portfolio'],
]

export function stageKeyFromName(name: string): StageKey {
  const lower = name.toLowerCase()
  for (const [needle, key] of STAGE_MATCHERS) {
    if (lower.includes(needle)) return key
  }
  return 'base'
}
