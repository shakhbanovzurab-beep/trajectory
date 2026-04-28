// API client for construction-domain onboarding (Phase 0).
// Kept separate from lib/api.ts to keep that file stable and to make
// the onboarding surface easy to evolve.

const BASE = '/api/onboarding/construction'

function authHeaders(): HeadersInit {
  const token = localStorage.getItem('auth_token')
  return token ? { Authorization: `Bearer ${token}` } : {}
}

async function postStep<T>(path: string, body: unknown): Promise<T> {
  const res = await fetch(`${BASE}${path}`, {
    method: 'POST',
    headers: { ...authHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  })
  if (!res.ok) {
    const err = await res.json().catch(() => ({ detail: 'Save failed' }))
    throw new Error(typeof err.detail === 'string' ? err.detail : 'Save failed')
  }
  return res.json() as Promise<T>
}

async function getJson<T>(path: string): Promise<T> {
  const res = await fetch(`${BASE}${path}`, { headers: authHeaders() })
  if (!res.ok) throw new Error('Fetch failed')
  return res.json() as Promise<T>
}

interface StudentProfile {
  user_id: string
  target_roles: string[]
  documentation_sections: string[]
  object_types: string[]
  tool_levels: Record<string, number>
  specialized_skills: string[]
  normative_docs: string[]
  completed_steps: string[]
  updated_at: string
}

interface EmployerProfile {
  user_id: string
  inn: string
  legal_name: string | null
  brand_name: string | null
  company_size: string | null
  cities: string[]
  company_type: string[]
  completed_steps: string[]
  updated_at: string
}

export interface INNSuggestion {
  inn: string
  legal_name: string
  ogrn: string | null
  legal_address: string | null
}

export const constructionApi = {
  getCatalogues: () => getJson<Record<string, unknown>>('/catalogues'),

  getStudentProfile: () => getJson<StudentProfile>('/student/profile'),
  saveStudentStep1: (b: unknown) => postStep<StudentProfile>('/student/step1', b),
  saveStudentStep2: (b: unknown) => postStep<StudentProfile>('/student/step2', b),
  saveStudentStep3: (b: unknown) => postStep<StudentProfile>('/student/step3', b),
  saveStudentStep4: (b: unknown) => postStep<StudentProfile>('/student/step4', b),
  saveStudentStep5: (b: unknown) => postStep<StudentProfile>('/student/step5', b),
  saveStudentStep6: (b: unknown) => postStep<StudentProfile>('/student/step6', b),
  saveStudentStep7: (b: unknown) => postStep<StudentProfile>('/student/step7', b),
  saveStudentStep8: (b: unknown) => postStep<StudentProfile>('/student/step8', b),

  getEmployerProfile: () => getJson<EmployerProfile>('/employer/profile'),
  saveEmployerStep1: (b: unknown) => postStep<EmployerProfile>('/employer/step1', b),
  saveEmployerStep2: (b: unknown) => postStep<EmployerProfile>('/employer/step2', b),

  innSuggest: async (q: string): Promise<INNSuggestion[]> => {
    if (q.trim().length < 2) return []
    const res = await fetch(`${BASE}/employer/inn-suggest?q=${encodeURIComponent(q)}`, {
      headers: authHeaders(),
    })
    if (!res.ok) return []
    return res.json()
  },
  innLookup: async (inn: string): Promise<INNSuggestion | null> => {
    const res = await fetch(`${BASE}/employer/inn-lookup?inn=${encodeURIComponent(inn)}`, {
      headers: authHeaders(),
    })
    if (!res.ok) return null
    const data = await res.json()
    return data ?? null
  },
}
