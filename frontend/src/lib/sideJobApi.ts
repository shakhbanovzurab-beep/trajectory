function getAuthHeaders(): HeadersInit {
  const token = localStorage.getItem('auth_token')
  return token
    ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
    : { 'Content-Type': 'application/json' }
}

async function fetchSJ<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${url}`, { headers: getAuthHeaders(), ...init })
  if (!response.ok) {
    const err = await response.json().catch(() => ({ detail: 'Request failed' }))
    throw new Error(err.detail || `Error ${response.status}`)
  }
  if (response.status === 204) return undefined as T
  return response.json()
}

function body(data: object): RequestInit {
  return { body: JSON.stringify(data) }
}

export type SideJobStatus =
  | 'DRAFT' | 'PUBLISHED' | 'ASSIGNED' | 'IN_PROGRESS'
  | 'IN_REVIEW' | 'ON_HOLD' | 'ACCEPTED' | 'CLOSED'
  | 'DECLINED' | 'CANCELLED' | 'DISPUTED' | 'ESCALATED'

export interface ToolRequirement {
  tool_slug: string
  min_level: number
  must: boolean
}

export interface CompensationInfo {
  amount: number | null
  currency: string
  note: string | null
}

export interface SideJob {
  id: string
  employer_id: string
  title: string
  description: string
  addressing_mode: string
  documentation_section: string | null
  tool_requirements: ToolRequirement[]
  deadline: string | null
  compensation: CompensationInfo
  status: SideJobStatus
  assigned_student_id: string | null
  created_at: string
  updated_at: string
}

export interface SideJobInvitation {
  id: number
  side_job_id: string
  student_id: string
  status: string
  invited_at: string
  responded_at: string | null
  expires_at: string | null
}

export interface SideJobHandshake {
  id: number
  side_job_id: string
  party: string
  accepted_at: string
  ip: string | null
  terms_version: string
  document_hash: string | null
  platform_signature: string | null
  signer_name: string | null
  signer_email: string | null
}

interface SideJobRating {
  id: number
  side_job_id: string
  rater_id: string
  ratee_id: string
  score: number
  comment: string | null
  created_at: string
}

export interface KanbanCard {
  id: number
  side_job_id: string
  column_name: string
  position: number
  title: string
  description: string | null
  checklist: { text: string; done: boolean }[]
  deadline: string | null
  time_estimate_minutes: number | null
  time_spent_minutes: number
  documentation_section: string | null
  created_by: string
  created_at: string
  updated_at: string
}

export interface CardLogEntry {
  id: number
  card_id: number
  actor_id: string
  action: string
  meta: Record<string, unknown>
  created_at: string
}

export const sideJobApi = {
  list: (role = 'all') =>
    fetchSJ<SideJob[]>(`/side-jobs?role=${role}`),

  get: (id: string) =>
    fetchSJ<SideJob>(`/side-jobs/${id}`),

  create: (data: object) =>
    fetchSJ<SideJob>('/side-jobs', { method: 'POST', ...body(data) }),

  update: (id: string, data: object) =>
    fetchSJ<SideJob>(`/side-jobs/${id}`, { method: 'PATCH', ...body(data) }),

  transition: (id: string, new_status: string) =>
    fetchSJ<SideJob>(`/side-jobs/${id}/transition`, { method: 'POST', ...body({ new_status }) }),

  myInvitation: (id: string) =>
    fetchSJ<SideJobInvitation | null>(`/side-jobs/${id}/invitations/mine`),

  respondInvitation: (id: string, accept: boolean) =>
    fetchSJ<SideJobInvitation>(`/side-jobs/${id}/invitations/respond?accept=${accept}`, { method: 'POST' }),

  requestOtp: (id: string) =>
    fetchSJ<void>(`/side-jobs/${id}/handshake/otp`, { method: 'POST' }),

  handshake: (id: string, otp_code: string) =>
    fetchSJ<SideJobHandshake>(`/side-jobs/${id}/handshake`, { method: 'POST', ...body({ otp_code }) }),

  getHandshakes: (id: string) =>
    fetchSJ<SideJobHandshake[]>(`/side-jobs/${id}/handshakes`),

  submitRating: (id: string, data: { ratee_id: string; score: number; comment?: string }) =>
    fetchSJ<SideJobRating>(`/side-jobs/${id}/ratings`, { method: 'POST', ...body(data) }),

  getRatings: (id: string) =>
    fetchSJ<SideJobRating[]>(`/side-jobs/${id}/ratings`),

  listCards: (jobId: string) =>
    fetchSJ<KanbanCard[]>(`/side-jobs/${jobId}/cards`),

  createCard: (jobId: string, data: object) =>
    fetchSJ<KanbanCard>(`/side-jobs/${jobId}/cards`, { method: 'POST', ...body(data) }),

  updateCard: (jobId: string, cardId: number, data: object) =>
    fetchSJ<KanbanCard>(`/side-jobs/${jobId}/cards/${cardId}`, { method: 'PATCH', ...body(data) }),

  deleteCard: (jobId: string, cardId: number) =>
    fetchSJ<void>(`/side-jobs/${jobId}/cards/${cardId}`, { method: 'DELETE' }),

  reorderCard: (jobId: string, data: object) =>
    fetchSJ<KanbanCard>(`/side-jobs/${jobId}/cards/reorder`, { method: 'POST', ...body(data) }),

  addFile: (jobId: string, cardId: number, data: { url: string; name: string }) =>
    fetchSJ<unknown>(`/side-jobs/${jobId}/cards/${cardId}/files`, { method: 'POST', ...body(data) }),

  getFiles: (jobId: string, cardId: number) =>
    fetchSJ<unknown>(`/side-jobs/${jobId}/cards/${cardId}/files`),

  addComment: (jobId: string, cardId: number, text: string) =>
    fetchSJ<unknown>(`/side-jobs/${jobId}/cards/${cardId}/comments`, { method: 'POST', ...body({ text }) }),

  getComments: (jobId: string, cardId: number) =>
    fetchSJ<unknown>(`/side-jobs/${jobId}/cards/${cardId}/comments`),

  getLog: (jobId: string, cardId: number) =>
    fetchSJ<CardLogEntry[]>(`/side-jobs/${jobId}/cards/${cardId}/log`),

  remove: (id: string) =>
    fetchSJ<void>(`/side-jobs/${id}`, { method: 'DELETE' }),

  bulkAction: (ids: string[], action: 'cancel' | 'publish' | 'delete') =>
    fetchSJ<{ processed: number; errors: string[] }>('/side-jobs/bulk', {
      method: 'POST', ...body({ ids, action }),
    }),
}
