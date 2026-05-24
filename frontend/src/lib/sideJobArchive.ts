/**
 * Server-backed soft archive of finished side-jobs (CLOSED / CANCELLED / RESOLVED / PAID).
 * The localStorage cache makes the UI instant — server persistence keeps it
 * synchronised across devices.
 */

import { sideJobApi } from './sideJobApi'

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

export async function archive(id: string): Promise<void> {
  const s = read()
  s.add(id)
  write(s)
  await sideJobApi.studentArchive(id)
}

export function getArchivedSet(): Set<string> {
  return read()
}

export const ARCHIVABLE_STATUSES = ['CLOSED', 'CANCELLED', 'RESOLVED', 'PAID'] as const
