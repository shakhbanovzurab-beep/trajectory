function getAuthHeaders(): HeadersInit {
  const token = localStorage.getItem('auth_token')
  return token
    ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
    : { 'Content-Type': 'application/json' }
}

async function fetchEmployer<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { headers: getAuthHeaders(), ...init })
  if (!response.ok) {
    const err = await response.json().catch(() => ({ detail: 'Request failed' }))
    throw new Error(err.detail || `Error ${response.status}`)
  }
  return response.json()
}

export interface CompanyProfile {
  id: number
  user_id: string
  company_name: string
  description: string | null
  website: string | null
  logo_url: string | null
  industry: string | null
  employee_count: string | null
  city: string | null
}

export interface EmployerVacancy {
  id: string
  title: string
  company: string
  salary_from: number | null
  salary_to: number | null
  experience: string
  area: string
  direction: string
  key_skills: string[]
  archived: boolean
  published_at: string | null
  created_at: string | null
}

interface EmployerVacancyDetail extends EmployerVacancy {
  salary_currency: string | null
  description: string | null
}

export interface EmployerCandidate {
  id: string
  name: string
  username: string | null
  job_title: string | null
  location: string | null
  skills: string[]
  experience_level: string | null
  has_resume: boolean
  desired_direction: string | null
  salary_expectation: string | null
  goals: string[]
  side_job_rating_avg: number | null
  side_job_rating_count: number
}

export interface SideJobReputationReview {
  score: number
  comment: string | null
  job_title: string
  rater_name: string
  created_at: string
}

export interface ConstructionProfilePublic {
  target_roles: string[]
  about_me: string | null
  specialized_skills: string[]
  soft_skills: string[]
  languages: string[]
  work_format: string[]
  weekly_load: string | null
  pay_expectation: string | null
}

export interface EmployerCandidateDetail extends EmployerCandidate {
  resume_text: string | null
  resume_filename: string | null
  avatar_url: string | null
  desired_direction: string | null
  salary_expectation: string | null
  goals: string[]
  course: number | null
  university: string | null
  github: string | null
  linkedin: string | null
  construction: ConstructionProfilePublic | null
  side_job_reviews: SideJobReputationReview[]
}

export interface CandidateRecommendation {
  candidate: EmployerCandidate
  match_score: number
  explanation: string
}

export interface EmployerInvitation {
  id: number
  employer_id: string
  candidate_id: string
  vacancy_id: string
  message: string | null
  status: string
  initiated_by: string
  created_at: string | null
  vacancy_title: string | null
  company_name: string | null
  candidate_name: string | null
}

export interface ChatMessage {
  id: number
  sender_id: string
  sender_name: string
  text: string
  is_read: boolean
  is_mine: boolean
  created_at: string | null
}

export interface TeamMember {
  id: number
  user_id: string | null
  name: string | null
  email: string
  role: 'admin' | 'hr'
  status: 'invited' | 'active'
}

export interface TeamContext {
  is_admin: boolean
  owner_id: string
}

export interface EmployerDashboard {
  total_vacancies: number
  active_vacancies: number
  total_invitations: number
  pending_invitations: number
  accepted_invitations: number
  declined_invitations: number
}

export const employerApi = {
  // Company Profile
  getCompanyProfile: () =>
    fetchEmployer<CompanyProfile | null>('/api/employer/company'),

  createCompanyProfile: (data: Omit<CompanyProfile, 'id' | 'user_id' | 'logo_url'>) =>
    fetchEmployer<CompanyProfile>('/api/employer/company', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  updateCompanyProfile: (data: Partial<Omit<CompanyProfile, 'id' | 'user_id' | 'logo_url'>>) =>
    fetchEmployer<CompanyProfile>('/api/employer/company', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  uploadCompanyLogo: async (file: File): Promise<{ logo_url: string }> => {
    const token = localStorage.getItem('auth_token')
    const formData = new FormData()
    formData.append('file', file)
    const response = await fetch('/api/employer/company/logo', {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    })
    if (!response.ok) throw new Error('Failed to upload logo')
    return response.json()
  },

  // Vacancies
  getVacancies: (params: { page?: number; limit?: number; search?: string } = {}) => {
    const sp = new URLSearchParams()
    if (params.page) sp.append('page', String(params.page))
    if (params.limit) sp.append('limit', String(params.limit))
    if (params.search) sp.append('search', params.search)
    const qs = sp.toString()
    return fetchEmployer<{ data: EmployerVacancy[]; total: number }>(`/api/employer/vacancies${qs ? '?' + qs : ''}`)
  },

  createVacancy: (data: {
    title: string
    company: string
    salary_from?: number | null
    salary_to?: number | null
    salary_currency?: string
    experience?: string
    key_skills?: string[]
    description?: string
    area?: string
    direction?: string
  }) =>
    fetchEmployer<{ id: string; title: string }>('/api/employer/vacancies', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getVacancy: (id: string) =>
    fetchEmployer<EmployerVacancyDetail>(`/api/employer/vacancies/${id}`),

  getVacancyAnalytics: (id: string) =>
    fetchEmployer<{ views: number; applies_external: number; applies_internal: number; favorites: number; skips: number }>(`/api/employer/vacancies/${id}/analytics`),

  getVacancyTips: (id: string) =>
    fetchEmployer<{ tips: { category: string; priority: string; message: string }[] }>(`/api/employer/vacancies/${id}/tips`),

  updateVacancy: (id: string, data: Record<string, unknown>) =>
    fetchEmployer<{ id: string; title: string }>(`/api/employer/vacancies/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  archiveVacancy: (id: string) =>
    fetchEmployer<{ archived: boolean }>(`/api/employer/vacancies/${id}`, {
      method: 'DELETE',
    }),

  bulkVacancyAction: (ids: string[], action: 'archive' | 'unarchive' | 'delete') =>
    fetchEmployer<{ affected: number }>('/api/employer/vacancies/bulk', {
      method: 'POST',
      body: JSON.stringify({ ids, action }),
    }),

  importVacancies: async (file: File): Promise<{ imported: number; total_rows: number }> => {
    const token = localStorage.getItem('auth_token')
    const formData = new FormData()
    formData.append('file', file)
    const response = await fetch('/api/employer/vacancies/import', {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    })
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'Import failed' }))
      throw new Error(err.detail || 'Import failed')
    }
    return response.json()
  },

  // Candidates
  getCandidates: (params: { page?: number; limit?: number; search?: string } = {}) => {
    const sp = new URLSearchParams()
    if (params.page) sp.append('page', String(params.page))
    if (params.limit) sp.append('limit', String(params.limit))
    if (params.search) sp.append('search', params.search)
    const qs = sp.toString()
    return fetchEmployer<EmployerCandidate[]>(`/api/employer/candidates${qs ? '?' + qs : ''}`)
  },

  getCandidate: (id: string) =>
    fetchEmployer<EmployerCandidateDetail>(`/api/employer/candidates/${id}`),

  // Team (multi-HR)
  getTeamContext: () =>
    fetchEmployer<TeamContext>('/api/employer/members/context'),

  getTeamMembers: () =>
    fetchEmployer<TeamMember[]>('/api/employer/members'),

  inviteTeamMember: (email: string) =>
    fetchEmployer<TeamMember>('/api/employer/members', {
      method: 'POST',
      body: JSON.stringify({ email }),
    }),

  removeTeamMember: (memberId: number) =>
    fetchEmployer<{ ok: boolean }>(`/api/employer/members/${memberId}`, {
      method: 'DELETE',
    }),

  getVacancyRecommendations: (vacancyId: string, page = 1, limit = 20) =>
    fetchEmployer<CandidateRecommendation[]>(`/api/employer/vacancies/${vacancyId}/recommendations?page=${page}&limit=${limit}`),

  downloadResume: async (candidateId: string, filename?: string) => {
    const token = localStorage.getItem('auth_token')
    const response = await fetch(`/api/employer/candidates/${candidateId}/resume`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    if (!response.ok) throw new Error('Resume not available')
    const blob = await response.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = filename || 'resume'
    a.click()
    URL.revokeObjectURL(url)
  },

  getResumeBlobUrl: async (candidateId: string): Promise<string> => {
    const token = localStorage.getItem('auth_token')
    const response = await fetch(`/api/employer/candidates/${candidateId}/resume`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
    })
    if (!response.ok) throw new Error('Resume not available')
    const blob = await response.blob()
    return URL.createObjectURL(blob)
  },

  // Invitations
  createInvitation: (data: { candidate_id: string; vacancy_id: string; message?: string }) =>
    fetchEmployer<EmployerInvitation>('/api/employer/invitations', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  getInvitations: (params: { page?: number; limit?: number } = {}) => {
    const sp = new URLSearchParams()
    if (params.page) sp.append('page', String(params.page))
    if (params.limit) sp.append('limit', String(params.limit))
    const qs = sp.toString()
    return fetchEmployer<EmployerInvitation[]>(`/api/employer/invitations${qs ? '?' + qs : ''}`)
  },

  acceptInvitation: (id: number) =>
    fetchEmployer<{ status: string }>(`/api/employer/invitations/${id}/accept`, { method: 'PUT' }),

  declineInvitation: (id: number) =>
    fetchEmployer<{ status: string }>(`/api/employer/invitations/${id}/decline`, { method: 'PUT' }),

  deleteInvitation: (id: number) =>
    fetchEmployer<{ ok: boolean }>(`/api/employer/invitations/${id}`, { method: 'DELETE' }),

  getMessages: (invitationId: number) =>
    fetchEmployer<ChatMessage[]>(`/api/employer/invitations/${invitationId}/messages`),

  sendMessage: (invitationId: number, text: string) =>
    fetchEmployer<ChatMessage>(`/api/employer/invitations/${invitationId}/messages`, {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),

  // Dashboard
  getDashboard: () =>
    fetchEmployer<EmployerDashboard>('/api/employer/dashboard'),

  // AI Chat
  sendChatStream: async (
    message: string,
    history: { role: string; content: string }[],
    onToken: (token: string) => void,
    candidateId?: string | null,
    signal?: AbortSignal,
  ): Promise<void> => {
    const token = localStorage.getItem('auth_token')
    const res = await fetch('/api/employer/chat/stream', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
      },
      body: JSON.stringify({ message, history, candidate_id: candidateId || null }),
      signal,
    })
    if (!res.ok) throw new Error('Chat request failed')
    const reader = res.body?.getReader()
    if (!reader) return
    const decoder = new TextDecoder()
    let buffer = ''
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      buffer += decoder.decode(value, { stream: true })
      const lines = buffer.split('\n')
      buffer = lines.pop() || ''
      for (const line of lines) {
        const trimmed = line.trim()
        if (!trimmed.startsWith('data: ')) continue
        const payload = trimmed.slice(6)
        if (payload === '[DONE]') return
        try { onToken(JSON.parse(payload)) } catch {}
      }
    }
  },

  globalSearch: async (q: string): Promise<{
    vacancies: { id: string; title: string; company: string; archived: boolean }[]
    candidates: { id: string; name: string; job_title: string | null; avatar_url: string | null; username: string | null }[]
  }> => {
    return fetchEmployer(`/api/employer/search?q=${encodeURIComponent(q)}`)
  },
}
