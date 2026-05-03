import { SideJob, SideJobDispute, SideJobStatus } from './sideJobApi'

function authHeaders(): HeadersInit {
  const token = localStorage.getItem('auth_token')
  return token
    ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
    : { 'Content-Type': 'application/json' }
}

async function fetchJSON<T>(url: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`/api${url}`, { headers: authHeaders(), ...init })
  if (!r.ok) {
    const err = await r.json().catch(() => ({ detail: `Error ${r.status}` }))
    throw new Error(err.detail || `Error ${r.status}`)
  }
  if (r.status === 204) return undefined as T
  return r.json()
}

export interface AdminDashboard {
  open_disputes: number
  in_arbitration: number
  avg_resolution_minutes_30d: number | null
  refund_volume_30d: number
  risky_jobs: number
}

export interface AuditEntry {
  id: number
  actor_id: string | null
  actor_role: string | null
  side_job_id: string | null
  action: string
  before: Record<string, unknown> | null
  after: Record<string, unknown> | null
  ip: string | null
  created_at: string
}

export interface DisputeResolveInput {
  resolution_text: string
  resolution_outcome:
    | 'refund_full' | 'refund_partial' | 'pay_in_full' | 'split' | 'reassign' | 'no_action'
  refund_amount?: number | null
}

export const adminSideJobApi = {
  dashboard: () =>
    fetchJSON<AdminDashboard>('/admin/side-jobs/dashboard'),

  listJobs: (params: { status?: string; limit?: number; offset?: number } = {}) => {
    const q = new URLSearchParams()
    if (params.status) q.set('status', params.status)
    if (params.limit) q.set('limit', String(params.limit))
    if (params.offset) q.set('offset', String(params.offset))
    return fetchJSON<SideJob[]>(`/admin/side-jobs?${q.toString()}`)
  },

  listDisputes: (onlyOpen = true) =>
    fetchJSON<SideJobDispute[]>(`/admin/side-jobs/disputes?only_open=${onlyOpen}`),

  assignDispute: (id: number) =>
    fetchJSON<SideJobDispute>(`/admin/side-jobs/disputes/${id}/assign`, { method: 'POST' }),

  resolveDispute: (id: number, body: DisputeResolveInput) =>
    fetchJSON<SideJobDispute>(`/admin/side-jobs/disputes/${id}/resolve`, {
      method: 'POST', body: JSON.stringify(body),
    }),

  forceState: (jobId: string, newStatus: SideJobStatus, reason?: string) =>
    fetchJSON<SideJob>(`/admin/side-jobs/${jobId}/force-state`, {
      method: 'POST',
      body: JSON.stringify({ new_status: newStatus, reason: reason ?? null }),
    }),

  audit: (params: { job_id?: string; actor_id?: string; action?: string; limit?: number } = {}) => {
    const q = new URLSearchParams()
    if (params.job_id) q.set('job_id', params.job_id)
    if (params.actor_id) q.set('actor_id', params.actor_id)
    if (params.action) q.set('action', params.action)
    if (params.limit) q.set('limit', String(params.limit))
    return fetchJSON<AuditEntry[]>(`/admin/side-jobs/audit?${q.toString()}`)
  },
}

export interface ReputationInfo {
  user_id: string
  avg_score: number | null
  total_ratings: number
  jobs_rated: number
  closed_count: number
  winner_count: number
  winner_rate: number | null
  on_time_rate: number | null
  dispute_lost_rate: number
}

export const reputationApi = {
  get: (userId: string) => fetchJSON<ReputationInfo>(`/users/${userId}/reputation`),
}
