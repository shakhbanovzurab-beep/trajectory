import { api } from './api'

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
}

export interface SideJobRating {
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
    api.get<SideJob[]>(`/side-jobs?role=${role}`).then(r => r.data),

  get: (id: string) =>
    api.get<SideJob>(`/side-jobs/${id}`).then(r => r.data),

  create: (data: object) =>
    api.post<SideJob>('/side-jobs', data).then(r => r.data),

  update: (id: string, data: object) =>
    api.patch<SideJob>(`/side-jobs/${id}`, data).then(r => r.data),

  transition: (id: string, new_status: string) =>
    api.post<SideJob>(`/side-jobs/${id}/transition`, { new_status }).then(r => r.data),

  myInvitation: (id: string) =>
    api.get<SideJobInvitation | null>(`/side-jobs/${id}/invitations/mine`).then(r => r.data),

  respondInvitation: (id: string, accept: boolean) =>
    api.post<SideJobInvitation>(
      `/side-jobs/${id}/invitations/respond?accept=${accept}`
    ).then(r => r.data),

  handshake: (id: string) =>
    api.post<SideJobHandshake>(`/side-jobs/${id}/handshake`).then(r => r.data),

  getHandshakes: (id: string) =>
    api.get<SideJobHandshake[]>(`/side-jobs/${id}/handshakes`).then(r => r.data),

  submitRating: (id: string, data: { ratee_id: string; score: number; comment?: string }) =>
    api.post<SideJobRating>(`/side-jobs/${id}/ratings`, data).then(r => r.data),

  getRatings: (id: string) =>
    api.get<SideJobRating[]>(`/side-jobs/${id}/ratings`).then(r => r.data),

  // Cards
  listCards: (jobId: string) =>
    api.get<KanbanCard[]>(`/side-jobs/${jobId}/cards`).then(r => r.data),

  createCard: (jobId: string, data: object) =>
    api.post<KanbanCard>(`/side-jobs/${jobId}/cards`, data).then(r => r.data),

  updateCard: (jobId: string, cardId: number, data: object) =>
    api.patch<KanbanCard>(`/side-jobs/${jobId}/cards/${cardId}`, data).then(r => r.data),

  deleteCard: (jobId: string, cardId: number) =>
    api.delete(`/side-jobs/${jobId}/cards/${cardId}`),

  reorderCard: (jobId: string, data: object) =>
    api.post<KanbanCard>(`/side-jobs/${jobId}/cards/reorder`, data).then(r => r.data),

  addFile: (jobId: string, cardId: number, data: { url: string; name: string }) =>
    api.post(`/side-jobs/${jobId}/cards/${cardId}/files`, data).then(r => r.data),

  getFiles: (jobId: string, cardId: number) =>
    api.get(`/side-jobs/${jobId}/cards/${cardId}/files`).then(r => r.data),

  addComment: (jobId: string, cardId: number, text: string) =>
    api.post(`/side-jobs/${jobId}/cards/${cardId}/comments`, { text }).then(r => r.data),

  getComments: (jobId: string, cardId: number) =>
    api.get(`/side-jobs/${jobId}/cards/${cardId}/comments`).then(r => r.data),

  getLog: (jobId: string, cardId: number) =>
    api.get<CardLogEntry[]>(`/side-jobs/${jobId}/cards/${cardId}/log`).then(r => r.data),
}
