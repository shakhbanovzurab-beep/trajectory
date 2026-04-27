// Thin client for /api/integrations/*. Matches the conventions of
// employerApi.ts — plain fetch with Bearer + JSON.

function getAuthHeaders(): HeadersInit {
  const token = localStorage.getItem('auth_token')
  return token
    ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
    : { 'Content-Type': 'application/json' }
}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { headers: getAuthHeaders(), ...init })
  if (!response.ok) {
    const err = await response.json().catch(() => ({ detail: 'Request failed' }))
    throw new Error(err.detail || `Error ${response.status}`)
  }
  return response.json()
}

export type IntegrationProviderKey = 'google' | 'microsoft' | 'yandex'

export type IntegrationStatus = 'active' | 'refreshing' | 'expired' | 'revoked' | 'error'

export interface IntegrationAccount {
  id: string
  provider: IntegrationProviderKey
  external_account_id: string
  display_name: string | null
  scopes: string[]
  status: IntegrationStatus
  expires_at: string | null
  last_refreshed_at: string | null
  last_error: string | null
  created_at: string | null
}

export const integrationsApi = {
  listAccounts: () =>
    request<IntegrationAccount[]>('/api/integrations/oauth/accounts'),

  authorize: async (provider: IntegrationProviderKey, returnTo = '/employer/settings/integrations') => {
    const data = await request<{ authorize_url: string }>(
      `/api/integrations/oauth/${provider}/authorize?return_to=${encodeURIComponent(returnTo)}`,
    )
    return data.authorize_url
  },

  revoke: (accountId: string) =>
    request<{ ok: boolean; id: string }>(
      `/api/integrations/oauth/accounts/${accountId}/revoke`,
      { method: 'POST' },
    ),
}

export const PROVIDER_LABELS: Record<IntegrationProviderKey, string> = {
  google: 'Google Calendar',
  microsoft: 'Microsoft 365',
  yandex: 'Яндекс',
}

export const STATUS_LABELS: Record<IntegrationStatus, string> = {
  active: 'Подключено',
  refreshing: 'Обновляется',
  expired: 'Истекло — нужна повторная авторизация',
  revoked: 'Отключено',
  error: 'Ошибка',
}
