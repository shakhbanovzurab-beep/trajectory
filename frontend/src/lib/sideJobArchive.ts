/**
 * Local-only archive of finished side-jobs (CLOSED / CANCELLED / RESOLVED).
 * Backend doesn't support hard delete of historical jobs, so users hide them
 * from their own list via localStorage. The archive is per-device.
 */

const KEY = 'side-jobs:archived'

function read(): Set<string> {
  try {
    const raw = localStorage.getItem(KEY)
    if (!raw) return new Set()
    const arr = JSON.parse(raw)
    return Array.isArray(arr) ? new Set(arr.map(String)) : new Set()
  } catch {
    return new Set()
  }
}

function write(ids: Set<string>): void {
  try { localStorage.setItem(KEY, JSON.stringify([...ids])) } catch { /* quota */ }
}

export function archive(id: string): void {
  const s = read()
  s.add(id)
  write(s)
}

export function getArchivedSet(): Set<string> {
  return read()
}

export const ARCHIVABLE_STATUSES = ['CLOSED', 'CANCELLED', 'RESOLVED', 'PAID'] as const
