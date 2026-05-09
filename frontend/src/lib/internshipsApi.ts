function getAuthHeaders(): HeadersInit {
  const token = localStorage.getItem('auth_token')
  return token
    ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
    : { 'Content-Type': 'application/json' }
}

async function api<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(`/api${url}`, { headers: getAuthHeaders(), ...init })
  if (!response.ok) {
    const err = await response.json().catch(() => ({ detail: 'Request failed' }))
    throw new Error(err.detail || `Error ${response.status}`)
  }
  if (response.status === 204) return undefined as T
  return response.json()
}

function body(data: unknown): RequestInit {
  return { body: JSON.stringify(data) }
}

export type PeriodStatus = 'draft' | 'active' | 'closed'
export type ApplicationDirection = 'student_apply' | 'company_invite'
export type ApplicationStatus =
  | 'pending'
  | 'accepted'
  | 'rejected'
  | 'withdrawn'
  | 'auto_rejected'
export type AgreementStatus =
  | 'pending_signatures'
  | 'active'
  | 'completed'
  | 'terminated'
export type HandshakeParty = 'student' | 'company'

export interface InternshipPeriod {
  id: string
  name: string
  starts_at: string
  ends_at: string
  status: PeriodStatus
  pre_start_notified_at: string | null
  created_at: string
}

export interface InternshipApplication {
  id: string
  period_id: string
  student_id: string
  company_user_id: string
  direction: ApplicationDirection
  cover_note: string | null
  payment_kind: 'paid' | 'unpaid'
  payment_amount: string | null
  currency: string
  status: ApplicationStatus
  rejection_reason: string | null
  applied_at: string
  reviewed_at: string | null
  counterparty_id: string | null
  counterparty_name: string | null
  counterparty_avatar_url: string | null
}

export interface InternshipAgreement {
  id: string
  period_id: string
  application_id: string
  student_id: string
  company_user_id: string
  payment_kind: 'paid' | 'unpaid'
  payment_amount: string | null
  currency: string
  terms: Record<string, unknown>
  status: AgreementStatus
  starts_at: string
  ends_at: string
  completed_at: string | null
}

export interface InternshipHandshake {
  id: number
  agreement_id: string
  party: HandshakeParty
  accepted_at: string
  document_hash: string | null
  platform_signature: string | null
  signer_name: string | null
  signer_email: string | null
}

export interface InternshipReview {
  id: number
  agreement_id: string
  rater_id: string
  ratee_id: string
  rater_role: 'student' | 'company'
  score: number
  comment: string | null
  skill_assessment: Record<string, unknown> | null
  created_at: string
}

export interface CompanyCard {
  user_id: string
  name: string
  legal_name: string | null
  inn: string | null
  industry: string | null
  company_size: string | null
  description: string | null
  logo_url: string | null
  avg_rating: number | null
  review_count: number
  match_score: number | null
  paid_offer: boolean
  payment_amount: string | null
  application_status: ApplicationStatus | null
}

export interface CompanyDetail extends CompanyCard {
  ogrn: string | null
  brand_name: string | null
  legal_address: string | null
  website: string | null
  cities: string[]
  company_type: string[]
  hr_contact: Record<string, unknown>
  decision_maker_contact: Record<string, unknown>
  decision_maker_role: string | null
  verified_at: string | null
  onboarding: Record<string, unknown> | null
  reviews: InternshipReview[]
}

export interface StudentCard {
  user_id: string
  name: string
  avatar_url: string | null
  university: string | null
  course: number | null
  target_roles: string[]
  specialized_skills: string[]
  soft_skills: string[]
  pay_min: number | null
  match_score: number | null
  invitation_status: ApplicationStatus | null
  application_status: ApplicationStatus | null
  gpa: number | null
}

export interface StudentDetail extends StudentCard {
  documentation_sections: string[]
  object_types: string[]
  tool_levels: Record<string, number>
  languages: string[]
  work_format: string[]
  normative_docs: string[]
  ai_tools: string[]
  practice_goal: string | null
  continue_after_practice: string | null
  about_me: string | null
  weekly_load: string | null
  pay_expectation: string | null
  travel_ready: string | null
  own_laptop: string | null
  portfolio_refs: Record<string, unknown>[]
  direction_program: string | null
  onboarding: Record<string, unknown> | null
}

export interface TrajectoryPayload {
  skills_to_develop?: { name: string; why?: string; priority?: string }[]
  educational_steps?: { title: string; description?: string; est_hours?: number; resources?: string[] }[]
  skill_gaps?: { name: string; severity?: string }[]
  career_directions?: { title: string; rationale?: string }[]
}

export interface InternshipMessage {
  id: number
  agreement_id: string
  author_id: string
  body: string
  created_at: string
  read_at: string | null
}

export interface EducationTrajectory {
  id: number
  student_id: string
  agreement_id: string | null
  model: string
  generated_at: string
  payload: TrajectoryPayload
  status: 'generated' | 'failed'
  error: string | null
}

function toQuery(params: Record<string, unknown>): string {
  const search = new URLSearchParams()
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      search.append(key, String(value))
    }
  })
  const qs = search.toString()
  return qs ? `?${qs}` : ''
}

export const internshipsApi = {
  getActivePeriod: () => api<InternshipPeriod | null>('/internships/period/active'),

  listCompanies: (params: {
    industry?: string
    company_size?: string
    paid_only?: boolean
    sort?: 'match' | 'rating' | 'name'
  } = {}) =>
    api<CompanyCard[]>(`/internships/companies${toQuery(params as Record<string, unknown>)}`),
  getCompany: (id: string) => api<CompanyDetail>(`/internships/companies/${id}`),

  listStudents: (params: {
    skill?: string
    course?: number
    sort?: 'match' | 'course' | 'name'
  } = {}) =>
    api<StudentCard[]>(`/internships/students${toQuery(params as Record<string, unknown>)}`),
  getStudent: (id: string) => api<StudentDetail>(`/internships/students/${id}`),

  listMyApplications: (periodId?: string) =>
    api<InternshipApplication[]>(
      `/internships/applications/me${periodId ? `?period_id=${periodId}` : ''}`,
    ),
  submitApplication: (input: {
    counterparty_id: string
    direction: ApplicationDirection
    cover_note?: string
    payment_kind?: 'paid' | 'unpaid'
    payment_amount?: number | null
  }) =>
    api<InternshipApplication>('/internships/applications', {
      method: 'POST',
      ...body(input),
    }),
  withdrawApplication: (id: string) =>
    api<void>(`/internships/applications/${id}/withdraw`, { method: 'POST' }),
  acceptApplication: (id: string) =>
    api<InternshipAgreement>(`/internships/applications/${id}/accept`, { method: 'POST' }),
  rejectApplication: (id: string, rejection_reason: string) =>
    api<void>(`/internships/applications/${id}/reject`, {
      method: 'POST',
      ...body({ rejection_reason }),
    }),

  listMyAgreements: (periodId?: string) =>
    api<InternshipAgreement[]>(
      `/internships/agreements/me${periodId ? `?period_id=${periodId}` : ''}`,
    ),
  getAgreement: (id: string) =>
    api<InternshipAgreement>(`/internships/agreements/${id}`),
  listHandshakes: (id: string) =>
    api<InternshipHandshake[]>(`/internships/agreements/${id}/handshakes`),
  requestHandshakeOtp: (id: string) =>
    api<void>(`/internships/agreements/${id}/handshake/otp`, { method: 'POST' }),
  signHandshake: (id: string, otp_code: string) =>
    api<InternshipHandshake>(`/internships/agreements/${id}/handshake`, {
      method: 'POST',
      ...body({ otp_code }),
    }),

  createReview: (
    agreementId: string,
    input: { score: number; comment?: string; skill_assessment?: Record<string, unknown> },
  ) =>
    api<InternshipReview>(`/internships/agreements/${agreementId}/review`, {
      method: 'POST',
      ...body(input),
    }),

  listMessages: (agreementId: string) =>
    api<InternshipMessage[]>(`/internships/agreements/${agreementId}/messages`),
  postMessage: (agreementId: string, content: string) =>
    api<InternshipMessage>(`/internships/agreements/${agreementId}/messages`, {
      method: 'POST',
      ...body({ body: content }),
    }),

  generateTrajectory: (agreementId: string) =>
    api<EducationTrajectory>(
      `/internships/agreements/${agreementId}/trajectory/generate`,
      { method: 'POST' },
    ),
  listTrajectories: () => api<EducationTrajectory[]>('/internships/me/trajectories'),
  latestTrajectory: () =>
    api<EducationTrajectory | null>('/internships/me/trajectories/latest'),

  admin: {
    listPeriods: () => api<InternshipPeriod[]>('/admin/internships/periods'),
    createPeriod: (input: {
      name: string
      starts_at: string
      ends_at: string
      status?: PeriodStatus
    }) =>
      api<InternshipPeriod>('/admin/internships/periods', {
        method: 'POST',
        ...body(input),
      }),
    updatePeriod: (id: string, input: Partial<InternshipPeriod>) =>
      api<InternshipPeriod>(`/admin/internships/periods/${id}`, {
        method: 'PATCH',
        ...body(input),
      }),
    deletePeriod: (id: string) =>
      api<void>(`/admin/internships/periods/${id}`, { method: 'DELETE' }),
  },
}
