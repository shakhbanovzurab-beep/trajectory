// API client for construction-domain employer vacancies (Phase 1).
// Separate from constructionApi.ts (onboarding) and from lib/api.ts (DS).

const BASE = '/api/employer/construction-vacancies'

function authHeaders(): HeadersInit {
  const token = localStorage.getItem('auth_token')
  return token ? { Authorization: `Bearer ${token}` } : {}
}

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { headers: authHeaders() })
  if (!res.ok) throw new Error(`Fetch failed: ${res.status}`)
  return res.json() as Promise<T>
}

async function send<T>(method: string, path: string, body?: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: body ? JSON.stringify(body) : undefined,
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Request failed' }))
    throw new Error(typeof err.detail === 'string' ? err.detail : 'Request failed')
  }
  return res.json() as Promise<T>
}

export interface ToolRequirement {
  tool_slug: string
  min_level: number
  must: boolean
}

export interface ConstructionVacancyPayload {
  title: string
  company: string
  description?: string | null
  area?: string
  direction?: string
  position_type?: string | null
  target_courses?: number[] | null
  documentation_section?: string[] | null
  object_types?: string[] | null
  work_format?: string[] | null
  duration_weeks?: number | null
  hours_per_week?: number | null
  start_date?: string | null
  end_date?: string | null
  required_tools?: ToolRequirement[]
  required_normatives?: string[] | null
  required_ai?: string[] | null
  required_soft_skills?: string[] | null
  selection_stages?: string[] | null
  compensation?: Record<string, unknown> | null
  salary_from?: number | null
  salary_to?: number | null
  salary_currency?: string | null
  experience?: string
  key_skills?: string[]
}

interface ConstructionVacancy extends ConstructionVacancyPayload {
  id: string
  archived: boolean
  published_at: string | null
  created_at: string | null
}

export const constructionVacancyApi = {
  list: (page = 1, limit = 20, search = '') =>
    getJson<{ data: ConstructionVacancy[]; total: number }>(
      `?page=${page}&limit=${limit}&search=${encodeURIComponent(search)}`,
    ),
  get: (id: string) => getJson<ConstructionVacancy>(`/${id}`),
  create: (payload: ConstructionVacancyPayload) =>
    send<{ id: string; title: string }>('POST', '', payload),
  update: (id: string, payload: Partial<ConstructionVacancyPayload>) =>
    send<{ id: string; title: string }>('PUT', `/${id}`, payload),
  catalogues: () =>
    getJson<{
      roles: { slug: string; label: string }[]
      tools: { slug: string; label: string; family: string }[]
      tool_levels: { value: number; label: string }[]
      documentation_sections: { slug: string; label: string; full_name: string }[]
      normative_docs: { slug: string; label: string }[]
      position_types: [string, string][]
      work_formats: [string, string][]
      object_types: [string, string][]
      directions: { value: string; label: string }[]
    }>('/catalogues/options'),
}
