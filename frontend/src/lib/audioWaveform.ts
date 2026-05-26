function hashString(s: string): number {
  let h = 2166136261
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return h >>> 0
}

/** Сжимает массив амплитуд до targetCount столбиков усреднением соседей.
 *  Возвращает исходный массив, если он уже не длиннее target. */
export function downsampleWaveform(data: number[], targetCount: number): number[] {
  if (data.length <= targetCount) return data
  const out: number[] = new Array(targetCount)
  for (let i = 0; i < targetCount; i++) {
    const start = Math.floor((i * data.length) / targetCount)
    const end = Math.max(start + 1, Math.floor(((i + 1) * data.length) / targetCount))
    let sum = 0
    for (let j = start; j < end; j++) sum += data[j]
    out[i] = sum / (end - start)
  }
  return out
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
