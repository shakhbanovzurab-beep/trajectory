function getAuthHeaders(): HeadersInit {
  const token = localStorage.getItem('auth_token')
  return token
    ? { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
    : { 'Content-Type': 'application/json' }
}

async function fetchAdmin<T>(url: string, init?: RequestInit): Promise<T> {
  const headers = { ...getAuthHeaders(), ...init?.headers } as HeadersInit
  const response = await fetch(url, { ...init, headers })
  if (!response.ok) {
    const err = await response.json().catch(() => ({ detail: 'Request failed' }))
    throw new Error(err.detail || `Error ${response.status}`)
  }
  return response.json()
}

interface AdminDashboard {
  total_users: number
  new_users_week: number
  new_users_month: number
  active_users_7d: number
  total_vacancies: number
  archived_vacancies: number
  parser_status: {
    status: string
    last_run: string | null
    vacancies_found: number
    vacancies_saved: number
    errors: number
  }
  user_growth: { date: string; count: number }[]
}

export interface AdminUser {
  id: string
  email: string
  name: string
  username: string | null
  is_verified: boolean
  is_blocked: boolean
  is_admin: boolean
  is_employer: boolean
  location: string | null
  job_title: string | null
  resume_filename: string | null
  onboarding: Record<string, unknown> | null
  created_at: string | null
  updated_at: string | null
}

export interface AdminVacancy {
  id: string
  title: string
  company: string
  salary_from: number | null
  salary_to: number | null
  experience: string
  area: string
  direction: string
  published_at: string | null
  url: string
  archived: boolean
  key_skills: string[]
  source: string
  hr_contact_url: string | null
  moderation_status: string
  expires_at: string | null
}

export interface AdminPendingVacancy extends AdminVacancy {
  raw_text: string | null
  forward_from: string | null
}

export interface CreateVacancyRequest {
  title: string
  company: string
  description?: string
  salary_from?: number | null
  salary_to?: number | null
  experience?: string
  area?: string
  direction?: string
  key_skills?: string[]
  hr_contact_url?: string
}

interface SystemSettings {
  smtp_configured: boolean
  smtp_host: string
  smtp_port: number
  deepseek_configured: boolean
  hh_token_configured: boolean
  parse_interval_hours: number
  database_host: string
}

export type CloudProvider = 'timeweb' | 'yandex'
export type CloudTestKind = 'storage' | 'cache'

export interface CloudConfig {
  storage_provider: CloudProvider
  cache_provider: CloudProvider
  db_provider: CloudProvider
  yc_s3_endpoint: string | null
  yc_s3_region: string | null
  yc_s3_access_key_masked: string
  yc_s3_secret_configured: boolean
  yc_s3_main_bucket: string | null
  yc_s3_portfolio_bucket: string | null
  yc_s3_employer_bucket: string | null
  yc_s3_public_url: string | null
  yc_master_sa_id: string | null
  yc_master_sa_key_configured: boolean
  yc_folder_id: string | null
  yc_iam_endpoint: string | null
  yc_valkey_configured: boolean
  yc_pg_host: string | null
  yc_pg_port: number | null
  yc_pg_database: string | null
  tw_redis_configured: boolean
}

export interface CloudConfigUpdate {
  storage_provider?: CloudProvider
  cache_provider?: CloudProvider
  db_provider?: CloudProvider
  yc_s3_endpoint?: string
  yc_s3_region?: string
  yc_s3_access_key?: string
  yc_s3_secret_key?: string
  yc_s3_main_bucket?: string
  yc_s3_portfolio_bucket?: string
  yc_s3_employer_bucket?: string
  yc_s3_public_url?: string
  yc_master_sa_id?: string
  yc_master_sa_key_json?: string
  yc_folder_id?: string
  yc_iam_endpoint?: string
  yc_valkey_url?: string
  yc_pg_host?: string
  yc_pg_port?: number
  yc_pg_database?: string
  tw_redis_url?: string
}

interface CloudTestResult {
  ok: boolean
  detail: string
}

export interface LiveKitRoom {
  name: string
  sid: string
  num_participants: number
  num_publishers: number
  creation_time: number
  active_recording: boolean
}

export interface LiveKitStats {
  available: boolean
  detail: string
  active_rooms: number
  total_participants: number
  soft_room_capacity: number
  load_pct: number
  rooms: LiveKitRoom[]
}

export interface PricingConfig {
  b2c_pro_price: number
  b2c_pro_days: number
  b2c_annual_price: number
  b2c_annual_days: number
  b2b_starter_price: number
  b2b_growth_price: number
  b2b_enterprise_price: number
}

export const adminApi = {
  getDashboard: () =>
    fetchAdmin<AdminDashboard>('/api/admin/dashboard'),

  getUsers: (params: { page?: number; limit?: number; search?: string; sort_by?: string; order?: string } = {}) => {
    const sp = new URLSearchParams()
    if (params.page) sp.append('page', String(params.page))
    if (params.limit) sp.append('limit', String(params.limit))
    if (params.search) sp.append('search', params.search)
    if (params.sort_by) sp.append('sort_by', params.sort_by)
    if (params.order) sp.append('order', params.order)
    const qs = sp.toString()
    return fetchAdmin<{ data: AdminUser[]; total: number }>(`/api/admin/users${qs ? '?' + qs : ''}`)
  },

  getUser: (id: string) =>
    fetchAdmin<AdminUser>(`/api/admin/users/${id}`),

  updateUser: (id: string, data: { is_blocked?: boolean; is_verified?: boolean; is_employer?: boolean; name?: string }) =>
    fetchAdmin<AdminUser>(`/api/admin/users/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  deleteUser: (id: string) =>
    fetchAdmin<{ message: string }>(`/api/admin/users/${id}`, { method: 'DELETE' }),

  getVacancies: (params: { page?: number; limit?: number; search?: string; direction?: string; archived?: boolean } = {}) => {
    const sp = new URLSearchParams()
    if (params.page) sp.append('page', String(params.page))
    if (params.limit) sp.append('limit', String(params.limit))
    if (params.search) sp.append('search', params.search)
    if (params.direction) sp.append('direction', params.direction)
    if (params.archived !== undefined) sp.append('archived', String(params.archived))
    const qs = sp.toString()
    return fetchAdmin<{ data: AdminVacancy[]; total: number }>(`/api/admin/vacancies${qs ? '?' + qs : ''}`)
  },

  updateVacancy: (id: string, data: { title?: string; company?: string; direction?: string; archived?: boolean; hr_contact_url?: string }) =>
    fetchAdmin<AdminVacancy>(`/api/admin/vacancies/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  createVacancy: (data: CreateVacancyRequest) =>
    fetchAdmin<AdminVacancy>('/api/admin/vacancies/create', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  bulkArchive: (vacancy_ids: string[], archive: boolean) =>
    fetchAdmin<{ message: string }>('/api/admin/vacancies/bulk-archive', {
      method: 'POST',
      body: JSON.stringify({ vacancy_ids, archive }),
    }),

  getPendingVacancies: (params: { page?: number; limit?: number } = {}) => {
    const sp = new URLSearchParams()
    if (params.page) sp.append('page', String(params.page))
    if (params.limit) sp.append('limit', String(params.limit))
    const qs = sp.toString()
    return fetchAdmin<{ data: AdminPendingVacancy[]; total: number }>(
      `/api/admin/vacancies/pending${qs ? '?' + qs : ''}`,
    )
  },

  moderateVacancy: (id: string, action: 'approve' | 'reject') =>
    fetchAdmin<{ id: string; moderation_status: string }>(`/api/admin/vacancies/${id}/moderate`, {
      method: 'POST',
      body: JSON.stringify({ action }),
    }),

  getParserStatus: () =>
    fetchAdmin<{ status: string; last_run: string | null; vacancies_found: number; vacancies_saved: number; errors: number }>('/api/admin/parser/status'),

  triggerParser: () =>
    fetchAdmin<{ status: string }>('/api/admin/parser/run', { method: 'POST' }),

  getSettings: () =>
    fetchAdmin<SystemSettings>('/api/admin/settings'),

  clearCache: () =>
    fetchAdmin<{ message: string }>('/api/admin/cache/clear', { method: 'POST' }),

  getPricing: () =>
    fetchAdmin<PricingConfig>('/api/admin/pricing'),

  updatePricing: (data: Partial<PricingConfig>) =>
    fetchAdmin<PricingConfig>('/api/admin/pricing', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  getCloudConfig: () =>
    fetchAdmin<CloudConfig>('/api/admin/cloud-config'),

  updateCloudConfig: (data: CloudConfigUpdate) =>
    fetchAdmin<CloudConfig>('/api/admin/cloud-config', {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  testCloudConfig: (kind: CloudTestKind, provider: CloudProvider, payload: CloudConfigUpdate) =>
    fetchAdmin<CloudTestResult>('/api/admin/cloud-config/test', {
      method: 'POST',
      body: JSON.stringify({ kind, provider, payload }),
    }),

  getLiveKitStats: () =>
    fetchAdmin<LiveKitStats>('/api/admin/livekit/stats'),

  getAnalytics: (days = 30) =>
    fetchAdmin<AnalyticsData>(`/api/admin/analytics?days=${days}`),

  // Company Reviews
  getCompanyReviews: (params: { page?: number; limit?: number; search?: string } = {}) => {
    const sp = new URLSearchParams()
    if (params.page) sp.append('page', String(params.page))
    if (params.limit) sp.append('limit', String(params.limit))
    if (params.search) sp.append('search', params.search)
    const qs = sp.toString()
    return fetchAdmin<{ data: AdminCompanyReview[]; total: number }>(`/api/admin/company-reviews${qs ? '?' + qs : ''}`)
  },

  getCompanyReviewStats: () =>
    fetchAdmin<CompanyReviewStats>('/api/admin/company-reviews/stats'),

  uploadCompanyReviews: async (file: File) => {
    const formData = new FormData()
    formData.append('file', file)
    const token = localStorage.getItem('auth_token')
    const response = await fetch('/api/admin/company-reviews/upload', {
      method: 'POST',
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      body: formData,
    })
    if (!response.ok) {
      const err = await response.json().catch(() => ({ detail: 'Upload failed' }))
      throw new Error(err.detail || `Error ${response.status}`)
    }
    return response.json() as Promise<UploadReviewsResult>
  },

  deleteCompanyReview: (id: number) =>
    fetchAdmin<{ ok: boolean }>(`/api/admin/company-reviews/${id}`, { method: 'DELETE' }),

  clearImportedReviews: () =>
    fetchAdmin<{ deleted: number }>('/api/admin/company-reviews', { method: 'DELETE' }),

  // Channel moderation
  getChannels: () =>
    fetchAdmin<AdminChannel[]>('/api/admin/channels'),

  getChannelMembers: (channelId: number) =>
    fetchAdmin<AdminChannelMember[]>(`/api/admin/channels/${channelId}/members`),

  banUserFromChannel: (channelId: number, userId: string, reason?: string) =>
    fetchAdmin<{ message: string }>(`/api/admin/channels/${channelId}/ban/${userId}`, {
      method: 'POST',
      body: JSON.stringify({ reason }),
    }),

  unbanUserFromChannel: (channelId: number, userId: string) =>
    fetchAdmin<{ message: string }>(`/api/admin/channels/${channelId}/ban/${userId}`, {
      method: 'DELETE',
    }),

  getChannelBans: (channelId: number) =>
    fetchAdmin<AdminChannelBan[]>(`/api/admin/channels/${channelId}/bans`),

  blockBroadcast: (channelId: number, reason?: string) =>
    fetchAdmin<{ ok: boolean }>(`/api/admin/channels/${channelId}/broadcast-block?reason=${encodeURIComponent(reason || '')}`, {
      method: 'POST',
    }),

  unblockBroadcast: (channelId: number) =>
    fetchAdmin<{ ok: boolean }>(`/api/admin/channels/${channelId}/broadcast-block`, {
      method: 'DELETE',
    }),

  sendChannelMessage: (channelId: number, text: string) =>
    fetchAdmin<{ id: number }>(`/api/admin/channels/${channelId}/send`, {
      method: 'POST',
      body: JSON.stringify({ text }),
    }),

  getChannelAdmins: (channelId: number) =>
    fetchAdmin<{ user_id: string; name: string; avatar_url: string | null; granted_at: string | null }[]>(
      `/api/admin/channels/${channelId}/admins`,
    ),

  assignChannelAdmin: (channelId: number, userId: string) =>
    fetchAdmin<{ ok: boolean }>(`/api/admin/channels/${channelId}/admins/${userId}`, {
      method: 'POST',
    }),

  removeChannelAdmin: (channelId: number, userId: string) =>
    fetchAdmin<{ ok: boolean }>(`/api/admin/channels/${channelId}/admins/${userId}`, {
      method: 'DELETE',
    }),

  getTokenUsage: (days = 30): Promise<TokenUsageResponse> =>
    fetch(`/api/admin/token-usage?days=${days}`, { headers: getAuthHeaders() }).then(r => r.json()),

  // ── Business metrics ──────────────────────────────────────
  getB2CMetrics: (period = 30) =>
    fetchAdmin<B2CMetrics>(`/api/admin/metrics/b2c?period=${period}`),

  getB2BMetrics: (period = 30) =>
    fetchAdmin<B2BMetrics>(`/api/admin/metrics/b2b?period=${period}`),

  getCohorts: (weeks = 8) =>
    fetchAdmin<CohortMatrix>(`/api/admin/metrics/cohorts?weeks=${weeks}`),

  getRFM: (segment: 'b2c' | 'b2b' = 'b2c') =>
    fetchAdmin<RFMResponse>(`/api/admin/metrics/rfm?segment=${segment}`),

  getFunnel: (period = 30) =>
    fetchAdmin<FunnelStage[]>(`/api/admin/metrics/funnel?period=${period}`),

  // ── Growth hypotheses ─────────────────────────────────────
  getHypotheses: (category?: string, status?: string) => {
    const qs = new URLSearchParams()
    if (category) qs.set('category', category)
    if (status) qs.set('status', status)
    return fetchAdmin<GrowthHypothesis[]>(`/api/admin/hypotheses${qs.toString() ? '?' + qs : ''}`)
  },

  createHypothesis: (data: HypothesisCreate) =>
    fetchAdmin<GrowthHypothesis>('/api/admin/hypotheses', {
      method: 'POST',
      body: JSON.stringify(data),
    }),

  generateHypotheses: (period = 30) =>
    fetchAdmin<GrowthHypothesis[]>(`/api/admin/hypotheses/generate?period=${period}`, { method: 'POST' }),

  updateHypothesis: (id: number, data: Partial<HypothesisCreate> & { status?: string; ai_comment?: string }) =>
    fetchAdmin<GrowthHypothesis>(`/api/admin/hypotheses/${id}`, {
      method: 'PUT',
      body: JSON.stringify(data),
    }),

  deleteHypothesis: (id: number) =>
    fetchAdmin<{ ok: boolean }>(`/api/admin/hypotheses/${id}`, { method: 'DELETE' }),

  // ── Email sender ─────────────────────────────────────────
  getEmailStats: () =>
    fetchAdmin<{ all: number; pro: number; employers: number }>('/api/admin/email/stats'),

  previewEmail: (subject: string, body_html: string) =>
    fetchAdmin<{ html: string }>('/api/admin/email/preview', {
      method: 'POST',
      body: JSON.stringify({ subject, body_html }),
    }),

  sendEmail: (data: { subject: string; body_html: string; recipient_mode: string; custom_emails?: string[] }) =>
    fetchAdmin<{ success: number; failed: number; total: number }>('/api/admin/email/send', {
      method: 'POST',
      body: JSON.stringify(data),
    }),
}

export interface TokenUsageDayRow {
  day: string
  model_group: string
  prompt_tokens: number
  completion_tokens: number
  total_tokens: number
  cost_usd: number
  cost_rub: number
  calls: number
}

export interface TokenUsageTotal {
  model_group: string
  total_tokens: number
  cost_usd: number
  cost_rub: number
  calls: number
}

export interface TokenUsageResponse {
  daily: TokenUsageDayRow[]
  totals: Record<string, TokenUsageTotal>
}

export interface AnalyticsData {
  summary: {
    total_views: number
    unique_sessions: number
    unique_users: number
    today_views: number
    today_sessions: number
    avg_duration: number
    bounce_rate: number
  }
  views_per_day: { date: string; views: number; sessions: number }[]
  top_pages: { path: string; count: number }[]
  browsers: { name: string; count: number }[]
  os: { name: string; count: number }[]
  devices: { type: string; count: number }[]
  screens: { resolution: string; count: number }[]
  languages: { lang: string; count: number }[]
  timezones: { tz: string; count: number }[]
  referrers: { url: string; count: number }[]
  pwa: { mode: string; count: number }[]
  themes: { theme: string; count: number }[]
  connections: { type: string; count: number }[]
  utm: { source: string; count: number }[]
  hourly: { hour: number; count: number }[]
  ips: { ip: string; count: number }[]
}

interface AdminChannel {
  id: number
  slug: string
  name: string
  admin_only: boolean
  member_count: number
  ban_count: number
}

interface AdminChannelMember {
  id: string
  name: string
  email: string
  avatar_url: string | null
  message_count: number
  is_banned: boolean
  ban_reason: string | null
  banned_at: string | null
  is_blocked: boolean
}

interface AdminChannelBan {
  id: number
  user_id: string
  user_name: string
  user_email: string
  reason: string | null
  banned_at: string
}

export interface AdminCompanyReview {
  id: number
  company_name: string
  job_title: string
  quality_score: number
  is_valid: boolean
  user_id: string
  metrics: Record<string, number | null> | null
  answers_count: number
  created_at: string | null
}

export interface CompanyReviewStats {
  total_reviews: number
  valid_reviews: number
  imported_reviews: number
  unique_companies: number
}

export interface UploadReviewsResult {
  imported: number
  skipped: number
  errors: string[]
  total_in_file: number
}

// ── Metrics types ──────────────────────────────────────────────

interface RetentionMetrics { d1: number; d7: number; d30: number }
export interface FunnelStage { label: string; count: number; rate: number }
interface FeatureUsageItem { event_type: string; count: number }
interface TrafficDay { date: string; sessions: number; users: number }
interface UTMRow { source: string | null; medium: string | null; campaign: string | null; sessions: number; users: number }

interface MAUPoint { month: string; mau: number }
interface UserGrowthPoint { month: string; new_users: number; returning_users: number }
interface DAUMAURatio { month: string; ratio: number }
interface ChannelRow { channel: string; sessions: number; users: number; pct: number }

interface B2CMetrics {
  period_days: number
  total_users: number
  new_users: number
  verified_users: number
  retention: RetentionMetrics
  churn_rate_monthly: number
  ttfv_days: number | null
  search_success_rate: number
  application_rate: number
  feature_usage: FeatureUsageItem[]
  daily_traffic: TrafficDay[]
  funnel: FunnelStage[]
  utm_campaigns: UTMRow[]
  mau_trend: MAUPoint[]
  user_growth_trend: UserGrowthPoint[]
  dau_mau_trend: DAUMAURatio[]
  acquisition_channels: ChannelRow[]
  ltv_rub: number
  b2c_price_rub: number
}

interface MRRPoint { month: string; mrr: number }

interface B2BMetrics {
  period_days: number
  mrr: number
  arr: number
  arpu: number
  active_subscriptions: number
  employer_churn_rate: number
  churn_revenue: number
  ltv: number
  burn_rate_monthly: number
  active_employers: number
  sales_cycle_days: number | null
  vacancy_fill_rate: number
  avg_candidates_per_vacancy: number
  mrr_trend: MRRPoint[]
  b2b_price_rub: number
}

export interface GrowthHypothesis {
  id: number
  title: string
  description: string | null
  category: string
  impact: number
  confidence: number
  ease: number
  ice_score: number
  expected_result: string | null
  status: string
  ai_comment: string | null
  is_ai_generated: boolean
  created_at: string
}

export interface HypothesisCreate {
  title: string
  description?: string
  category: string
  impact: number
  confidence: number
  ease: number
  expected_result?: string
  status?: string
}

export interface RFMEntry {
  user_id: string; name: string; email: string
  recency_days: number; frequency: number; monetary: number
  r_score: number; f_score: number; m_score: number
  segment: string
}
interface RFMResponse {
  segment_distribution: Record<string, number>
  users: RFMEntry[]
  total: number
}

export interface CohortMatrix {
  cohorts: string[]
  matrix: (number | null)[][]
  sizes: number[]
}

export interface AiChatMessage { role: 'user' | 'assistant'; content: string }

export function getAdminAuthHeaders(): HeadersInit {
  const token = localStorage.getItem('auth_token')
  return token ? { Authorization: `Bearer ${token}` } : {}
}
