// Client for the outcome capture endpoint (Phase 1).
// Currently exposes a single POST that wraps `/api/outcome` (added by the
// backend hook surface). The endpoint may also be called via the existing
// invitation routes — this is the explicit-button path for "hired/rejected".

const BASE = '/api/outcome'

function authHeaders(): HeadersInit {
  const token = localStorage.getItem('auth_token')
  return token ? { Authorization: `Bearer ${token}` } : {}
}

export type OutcomeEvent =
  | 'invited'
  | 'interview_scheduled'
  | 'interview_completed'
  | 'offer_sent'
  | 'hired'
  | 'rejected_by_employer'
  | 'withdrawn_by_candidate'

export const outcomeApi = {
  record: async (vacancy_id: string, candidate_id: string, event: OutcomeEvent): Promise<void> => {
    const res = await fetch(BASE, {
      method: 'POST',
      headers: { ...authHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ vacancy_id, candidate_id, event }),
    })
    if (!res.ok) {
      const err = await res.json().catch(() => ({ detail: 'Failed' }))
      throw new Error(typeof err.detail === 'string' ? err.detail : 'Failed')
    }
  },
}
