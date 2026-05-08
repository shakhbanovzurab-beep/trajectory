/**
 * Derived OVERDUE marker — purely frontend, computed from deadline + status.
 * Shown as a red banner / pill so neither side has to wait for a backend job.
 */

import { SideJob, SideJobStatus } from './sideJobApi'

const ACTIVE_STATUSES: SideJobStatus[] = [
  'IN_PROGRESS', 'SUBMITTED', 'REVIEW', 'REVISION', 'MATCHING',
]

export function isOverdue(job: SideJob): boolean {
  if (!job.deadline) return false
  if (!ACTIVE_STATUSES.includes(job.status)) return false
  return new Date(job.deadline).getTime() < Date.now()
}
