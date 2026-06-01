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
  | 'DRAFT' | 'PUBLISHED' | 'MATCHING' | 'IN_PROGRESS'
  | 'SUBMITTED' | 'REVIEW' | 'REVISION'
  | 'ACCEPTED' | 'PAID' | 'CLOSED'
  | 'CANCELLED' | 'DISPUTED' | 'ARBITRATION' | 'RESOLVED'

export type SideJobTemplate = 'drawing' | 'calculation' | 'fieldwork' | 'photo_report' | 'general'
export type SideJobMode = 'named' | 'open' | 'broadcast'
export type AssignmentKind = 'individual' | 'group'
export type SelectionMode = 'first_come' | 'manual_pick' | 'contest'
export type PaymentRule = 'single_winner' | 'split_top_n' | 'equal_all_accepted'

export interface ToolRequirement {
  tool_slug: string
  min_level: number
  must: boolean
}

export interface CompensationInfo {
  amount: number | null
  currency: string
  note: string | null
  late_fee_pct_per_day?: number
  late_fee_cap_pct?: number
}

export interface SubmissionRequirements {
  min_files: number
  min_photos: number
  require_geo: boolean
  require_exif: boolean
  require_summary: boolean
  allowed_kinds: string[]
  allowed_mime: string[]
}

export interface SideJob {
  id: string
  employer_id: string
  title: string
  description: string
  template: SideJobTemplate
  mode: SideJobMode
  assignment_kind: AssignmentKind
  selection_mode: SelectionMode
  payment_rule: PaymentRule
  winner_count: number
  total_budget: string | null
  currency: string
  documentation_section: string | null
  tool_requirements: ToolRequirement[]
  submission_requirements: Partial<SubmissionRequirements>
  deadline: string | null
  compensation: CompensationInfo
  status: SideJobStatus
  risk_score: number
  terms_version: string
  assigned_student_id: string | null
  overdue_at?: string | null
  late_breach_count?: number
  student_archived_at?: string | null
  created_at: string
  updated_at: string
  is_overdue?: boolean
  late_fee_pct?: number
  payment_url?: string | null
}

export interface SideJobNotif {
  id: number
  kind: string
  title: string
  body: string | null
  link_url: string | null
  created_at: string
}

export interface SideJobNotifJobCount {
  total: number
  chat: number
  submissions: number
  other: number
}

export interface SideJobNotifSummary {
  total: number
  per_job: Record<string, SideJobNotifJobCount>
  recent: SideJobNotif[]
}

interface AcceptOptions {
  discount_pct?: number
  new_deadline?: string | null
  note?: string | null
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

export interface SideJobApplication {
  id: number
  side_job_id: string
  student_id: string
  cover_note: string | null
  status: 'pending' | 'accepted' | 'rejected' | 'withdrawn'
  applied_at: string
  reviewed_at: string | null
}

export interface SideJobAssignee {
  id: number
  side_job_id: string
  student_id: string
  role: string | null
  share_pct: string | null
  joined_at: string
  left_at: string | null
}

export interface SideJobAttachment {
  id: number
  submission_id: number | null
  side_job_id: string
  s3_key: string
  filename: string
  kind: 'drawing' | 'calculation' | 'photo' | 'document' | 'geo' | 'other'
  mime: string
  size_bytes: number
  sha256: string | null
  exif: Record<string, unknown> | null
  geo: Record<string, unknown> | null
  uploaded_by: string
  created_at: string
  url: string | null
}

export interface SideJobSubmission {
  id: number
  side_job_id: string
  student_id: string
  version: number
  summary: string | null
  time_spent_minutes: number | null
  is_final: boolean
  submitted_at: string | null
  score: number | null
  is_winner: boolean
  award_amount: string | null
  awarded_at: string | null
  revision_note: string | null
  created_at: string
}

type DisputeCategory = 'quality' | 'deadline' | 'scope' | 'payment' | 'behaviour' | 'other'
type DisputeOutcome =
  | 'refund_full' | 'refund_partial' | 'pay_in_full' | 'split' | 'reassign' | 'no_action'

interface SideJobDispute {
  id: number
  side_job_id: string
  initiator_id: string
  category: DisputeCategory
  description: string
  evidence_attachments: number[]
  status: 'open' | 'in_review' | 'resolved'
  assigned_admin_id: string | null
  resolution_outcome: DisputeOutcome | null
  resolution_text: string | null
  created_at: string
  resolved_at: string | null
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
  is_primary: boolean
  assignee_id: string | null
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

export interface SubmissionAttachmentInput {
  s3_key: string
  filename: string
  kind: SideJobAttachment['kind']
  mime: string
  size_bytes: number
  sha256?: string | null
  exif?: Record<string, unknown> | null
  geo?: Record<string, unknown> | null
}

interface SubmissionInput {
  summary?: string | null
  time_spent_minutes?: number | null
  attachments: SubmissionAttachmentInput[]
}

interface WalletInfo {
  user_id: string
  kind: string
  currency: string
  balance: string
  hold_balance: string
}

export interface SideJobChatInfo {
  job_id: string
  title: string
  admin_present: boolean
}

export interface SideJobChatMessage {
  id: number
  side_job_id: string
  sender_id: string
  sender_name: string | null
  text: string | null
  file_url: string | null
  file_name: string | null
  file_size: number | null
  file_content_type: string | null
  created_at: string | null
}

interface UploadResult {
  s3_key: string
  filename: string
  mime: string
  size_bytes: number
  sha256: string
}

interface EscrowTransaction {
  id: number
  side_job_id: string
  op_type: 'hold' | 'capture' | 'refund' | 'payout'
  amount: string
  currency: string
  from_user_id: string | null
  to_user_id: string | null
  status: 'pending' | 'succeeded' | 'failed'
  t_bank_payment_id: string | null
  created_at: string
}

export const sideJobApi = {
  list: (role = 'all', opts?: { includeArchived?: boolean }) =>
    fetchSJ<SideJob[]>(`/side-jobs?role=${role}${opts?.includeArchived ? '&include_archived=true' : ''}`),

  get: (id: string) =>
    fetchSJ<SideJob>(`/side-jobs/${id}`),

  create: (data: object) =>
    fetchSJ<SideJob>('/side-jobs', { method: 'POST', ...body(data) }),

  update: (id: string, data: object) =>
    fetchSJ<SideJob>(`/side-jobs/${id}`, { method: 'PATCH', ...body(data) }),

  transition: (id: string, new_status: SideJobStatus) =>
    fetchSJ<SideJob>(`/side-jobs/${id}/transition`, { method: 'POST', ...body({ new_status }) }),

  accept: (id: string, opts: AcceptOptions = {}) =>
    fetchSJ<SideJob>(`/side-jobs/${id}/accept`, { method: 'POST', ...body({ discount_pct: opts.discount_pct ?? 0, new_deadline: opts.new_deadline ?? null, note: opts.note ?? null }) }),

  overdueAction: (id: string, data: {
    action: 'accept_with_compensation' | 'request_revision' | 'refuse'
    custom_discount_pct?: number | null
    revision_note?: string | null
    new_deadline?: string | null
  }) =>
    fetchSJ<SideJob>(`/side-jobs/${id}/overdue-action`, { method: 'POST', ...body(data) }),

  studentArchive: (id: string) =>
    fetchSJ<SideJob>(`/side-jobs/${id}/student-archive`, { method: 'POST' }),

  studentUnarchive: (id: string) =>
    fetchSJ<SideJob>(`/side-jobs/${id}/student-unarchive`, { method: 'POST' }),

  remove: (id: string) =>
    fetchSJ<void>(`/side-jobs/${id}`, { method: 'DELETE' }),

  bulkAction: (ids: string[], action: 'cancel' | 'publish' | 'delete') =>
    fetchSJ<{ processed: number; errors: string[] }>('/side-jobs/bulk', {
      method: 'POST', ...body({ ids, action }),
    }),

  myInvitation: (id: string) =>
    fetchSJ<SideJobInvitation | null>(`/side-jobs/${id}/invitations/mine`),

  respondInvitation: (id: string, accept: boolean) =>
    fetchSJ<SideJobInvitation>(`/side-jobs/${id}/invitations/respond?accept=${accept}`, { method: 'POST' }),

  listInvitations: (id: string) =>
    fetchSJ<SideJobInvitation[]>(`/side-jobs/${id}/invitations`),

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

  apply: (id: string, cover_note?: string | null) =>
    fetchSJ<SideJobApplication>(`/side-jobs/${id}/applications`, {
      method: 'POST', ...body({ cover_note: cover_note ?? null }),
    }),

  listApplications: (id: string) =>
    fetchSJ<SideJobApplication[]>(`/side-jobs/${id}/applications`),

  myApplication: (id: string) =>
    fetchSJ<SideJobApplication | null>(`/side-jobs/${id}/applications/mine`),

  withdrawApplication: (id: string) =>
    fetchSJ<SideJobApplication>(`/side-jobs/${id}/applications/mine`, { method: 'DELETE' }),

  reviewApplication: (id: string, appId: number, action: 'accept' | 'reject') =>
    fetchSJ<SideJobApplication>(`/side-jobs/${id}/applications/${appId}/review`, {
      method: 'POST', ...body({ action }),
    }),

  listAssignees: (id: string) =>
    fetchSJ<SideJobAssignee[]>(`/side-jobs/${id}/assignees`),

  addAssignee: (id: string, data: { student_id: string; role?: string | null; share_pct?: number | null }) =>
    fetchSJ<SideJobAssignee>(`/side-jobs/${id}/assignees`, { method: 'POST', ...body(data) }),

  updateAssignee: (id: string, studentId: string, data: { role?: string | null; share_pct?: number | null }) =>
    fetchSJ<SideJobAssignee>(`/side-jobs/${id}/assignees/${studentId}`, { method: 'PATCH', ...body(data) }),

  removeAssignee: (id: string, studentId: string) =>
    fetchSJ<void>(`/side-jobs/${id}/assignees/${studentId}`, { method: 'DELETE' }),

  saveDraft: (id: string, data: SubmissionInput) =>
    fetchSJ<SideJobSubmission>(`/side-jobs/${id}/submissions/draft`, { method: 'POST', ...body(data) }),

  finalize: (id: string, data: SubmissionInput) =>
    fetchSJ<SideJobSubmission>(`/side-jobs/${id}/submissions/finalize`, { method: 'POST', ...body(data) }),

  listSubmissions: (id: string) =>
    fetchSJ<SideJobSubmission[]>(`/side-jobs/${id}/submissions`),

  submissionAttachments: (id: string, subId: number) =>
    fetchSJ<SideJobAttachment[]>(`/side-jobs/${id}/submissions/${subId}/attachments`),

  scoreSubmission: (id: string, subId: number, score: number) =>
    fetchSJ<SideJobSubmission>(`/side-jobs/${id}/submissions/${subId}/score`, {
      method: 'POST', ...body({ score }),
    }),

  awardSubmission: (id: string, subId: number, award_amount: number) =>
    fetchSJ<SideJobSubmission>(`/side-jobs/${id}/submissions/${subId}/award`, {
      method: 'POST', ...body({ award_amount }),
    }),

  requestRevision: (id: string, subId: number, note: string) =>
    fetchSJ<SideJobSubmission>(`/side-jobs/${id}/submissions/${subId}/revision-request`, {
      method: 'POST', ...body({ note }),
    }),

  fileDispute: (id: string, data: { category: DisputeCategory; description: string; evidence_attachments?: number[] }) =>
    fetchSJ<SideJobDispute>(`/side-jobs/${id}/disputes`, {
      method: 'POST', ...body({ evidence_attachments: [], ...data }),
    }),

  listDisputes: (id: string) =>
    fetchSJ<SideJobDispute[]>(`/side-jobs/${id}/disputes`),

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

  jobTransactions: (jobId: string) =>
    fetchSJ<EscrowTransaction[]>(`/wallet/jobs/${jobId}/transactions`),

  myWallets: () =>
    fetchSJ<WalletInfo[]>('/wallet'),

  getChat: (jobId: string) =>
    fetchSJ<SideJobChatInfo>(`/side-jobs/${jobId}/chat`),

  listChatMessages: (jobId: string, afterId = 0) =>
    fetchSJ<SideJobChatMessage[]>(`/side-jobs/${jobId}/chat/messages?after_id=${afterId}&limit=100`),

  sendChatMessage: (jobId: string, text: string) =>
    fetchSJ<SideJobChatMessage>(`/side-jobs/${jobId}/chat/messages`, { method: 'POST', ...body({ text }) }),

  uploadChatFile: async (jobId: string, file: File, text?: string): Promise<SideJobChatMessage> => {
    const fd = new FormData()
    fd.append('file', file)
    if (text) fd.append('text', text)
    const token = localStorage.getItem('auth_token')
    const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {}
    const r = await fetch(`/api/side-jobs/${jobId}/chat/messages/upload`, {
      method: 'POST', headers, body: fd,
    })
    if (!r.ok) {
      const e = await r.json().catch(() => ({ detail: 'Upload failed' }))
      throw new Error(e.detail || 'Upload failed')
    }
    return r.json()
  },

  uploadFile: async (jobId: string, file: File): Promise<UploadResult> => {
    const fd = new FormData()
    fd.append('file', file)
    const token = localStorage.getItem('auth_token')
    const headers: HeadersInit = token ? { Authorization: `Bearer ${token}` } : {}
    const r = await fetch(`/api/side-jobs/${jobId}/uploads`, {
      method: 'POST', headers, body: fd,
    })
    if (!r.ok) {
      const e = await r.json().catch(() => ({ detail: 'Upload failed' }))
      throw new Error(e.detail || 'Upload failed')
    }
    return r.json()
  },

  notifSummary: (): Promise<SideJobNotifSummary> =>
    fetchSJ<SideJobNotifSummary>('/inbox/side-jobs/summary'),

  markJobNotifRead: (jobId: string, tab?: string): Promise<{ marked: number }> =>
    fetchSJ<{ marked: number }>(
      `/inbox/side-jobs/${jobId}/read${tab ? `?tab=${tab}` : ''}`,
      { method: 'POST' },
    ),
}

