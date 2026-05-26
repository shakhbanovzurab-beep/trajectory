function hashString(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** Сжимает массив амплитуд до targetCount столбиков: берёт пик в каждом
 *  бакете и нормализует к глобальному максимуму — динамика сохраняется,
 *  максимальный столбик всегда равен 1. */
export function downsampleWaveform(data: number[], targetCount: number): number[] {
  if (data.length === 0) return []
  const buckets: number[] = new Array(Math.min(targetCount, data.length))
  for (let i = 0; i < buckets.length; i++) {
    const start = Math.floor((i * data.length) / buckets.length)
    const end = Math.max(start + 1, Math.floor(((i + 1) * data.length) / buckets.length))
    let peak = 0
    for (let j = start; j < end; j++) if (data[j] > peak) peak = data[j]
    buckets[i] = peak
  }
  let max = 0
  for (const v of buckets) if (v > max) max = v
  if (max <= 0) return buckets
  return buckets.map((v) => v / max)
}

/** Детерминированный генератор столбиков waveform по строковому seed.
 *  Возвращает массив высот 0..1 с огибающей sin(πt) — края ниже, центр выше. */
export function generateWaveformBars(seed: string, count: number): number[] {
  let x = hashString(seed) || 1
  const out: number[] = []
  for (let i = 0; i < count; i++) {
    x = (Math.imul(x, 1103515245) + 12345) & 0x7fffffff
    const r = x / 0x7fffffff
    const t = count > 1 ? i / (count - 1) : 0.5
    const envelope = Math.sin(t * Math.PI) * 0.45 + 0.55
    out.push(Math.min(1, 0.18 + r * 0.55 + envelope * 0.25))
  }
  return out
}
