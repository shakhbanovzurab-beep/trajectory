export interface Vacancy {
  id: string
  title: string
  company: string
  employer_id: string | null
  employer_url: string | null
  employer_logo: string | null
  salary_from: number | null
  salary_to: number | null
  salary_currency: string | null
  salary_period: string | null
  experience: string
  key_skills: string[]
  area: string
  published_at: string
  url: string
  direction: string
  source?: string
  hr_contact_url?: string | null
}

export interface VacancyDetail extends Vacancy {
  description: string | null
  title_en: string | null
  description_en: string | null
  company_description: string | null
  company_website: string | null
  company_industry: string | null
  company_city: string | null
  company_employee_count: string | null
}

export interface DashboardStats {
  totalVacancies: number
  avgSalary: number
  mostDemandedSkill: string
  newThisWeek: number
  directionDistribution: { name: string; value: number }[]
  topSkills: { name: string; count: number; avgSalary: number }[]
  salaryDistribution: { range: string; count: number }[]
  dailyTrend: { date: string; count: number }[]
}

interface AnalyticsOverview {
  salaryByExperience: { experience: string; count: number; avgSalary: number; minSalary: number; maxSalary: number }[]
  experienceDistribution: { experience: string; count: number }[]
  salaryByArea: { area: string; count: number; avgSalary: number }[]
  topCompanies: { company: string; count: number; avgSalary: number }[]
  salaryByDirection: { direction: string; count: number; avgSalary: number }[]
  remoteStats: { remote: number; office: number }
  skillsTrend: { months: string[]; skills: { name: string; data: number[] }[] }
}

export interface OnboardingData {
  current_role?: string
  experience_level?: string
  desired_direction?: string
  goals?: string[]
  pain_points?: string[]
  salary_expectation?: string
  preferred_format?: string
}

export interface ChannelInfo {
  id: number
  slug: string
  name: string
  description: string | null
  admin_only: boolean
  pinned_message: string | null
  member_count: number
  last_message: string | null
  last_message_at: string | null
  unread_count?: number
}

export interface DMConversation {
  id: number
  user_id: string
  user_name: string
  user_avatar: string | null
  user_job_title: string | null
  last_message: string | null
  last_message_at: string | null
  unread_count: number
}

export interface DMMessage {
  id: number
  conversation_id: number
  sender_id: string
  sender_name: string
  sender_avatar: string | null
  text: string | null
  message_type: 'text' | 'voice' | 'video_note'
  file_url: string | null
  file_name: string | null
  file_size: number | null
  file_content_type: string | null
  duration: number | null
  waveform_data: number[] | null
  thumbnail_url: string | null
  is_read: boolean
  is_mine: boolean
  reply_to_id: number | null
  reply_preview: string | null
  transcription: string | null
  reactions: { emoji: string; count: number; reacted: boolean }[]
  created_at: string | null
  // Client-side fields
  _translated?: boolean
  _translatedText?: string | null
  _isTranslating?: boolean
  _isTranscribing?: boolean
  _uploading?: boolean
}

export interface DMSearchUser {
  id: string
  name: string
  avatar_url: string | null
  job_title: string | null
}

export interface ChannelReaction {
  emoji: string
  count: number
  reacted: boolean
}

export interface LiveStreamSession {
  id: number
  title: string
  status: string
  source_type: string
  host_name: string
  viewer_count: number
  peak_viewers: number
  started_at: string | null
  ended_at: string | null
  recording_url: string | null
  rtmp_url?: string
  stream_key?: string
}

export interface MessageMention {
  user_id: string
  username: string
  offset: number
  length: number
}

export interface ChannelMemberSuggestion {
  user_id: string
  username: string
  name: string
  avatar_url: string | null
}

export interface ChannelMessageData {
  id: number
  channel_id: number
  sender_id: string
  sender_name: string
  sender_avatar: string | null
  text: string | null
  message_type: 'text' | 'voice' | 'video_note'
  file_url: string | null
  file_name: string | null
  file_size: number | null
  file_content_type: string | null
  duration: number | null
  waveform_data: number[] | null
  thumbnail_url: string | null
  transcription: string | null
  reply_to_id: number | null
  reply_preview: string | null
  reactions: ChannelReaction[]
  is_mine: boolean
  mentions?: MessageMention[]
  created_at: string | null
  // Client-side fields for translate/edit
  _translated?: boolean
  _translatedText?: string | null
  _originalText?: string | null
  _isTranslating?: boolean
  _isTranscribing?: boolean
  _uploading?: boolean
}

export interface UserProfile {
  id: string
  email: string
  name: string
  username: string | null
  location: string | null
  job_title: string | null
  github: string | null
  linkedin: string | null
  resume_filename: string | null
  avatar_url: string | null
  onboarding: OnboardingData | null
  onboarding_domain?: string | null
  university?: string | null
  course?: number | null
  phone?: string | null
  telegram?: string | null
  is_verified: boolean
  is_admin?: boolean
  is_employer?: boolean
  subscription_plan?: string
  pro_until?: string | null
  oauth_provider?: string | null
  pro_free?: boolean
}

function getAuthHeaders(): HeadersInit {
  const token = localStorage.getItem('auth_token')
  return token ? { Authorization: `Bearer ${token}` } : {}
}

function dataUrlToBlob(dataUrl: string): Blob {
  const [header, b64] = dataUrl.split(',', 2)
  const mime = /data:([^;]+)/.exec(header)?.[1] || 'application/octet-stream'
  const binary = atob(b64)
  const bytes = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i)
  return new Blob([bytes], { type: mime })
}

export const api = {
  register: async (
    email: string, password: string, name: string,
    isEmployer: boolean = false, username?: string,
    acceptMarketing: boolean = false,
  ): Promise<{ email: string; message: string; code?: string }> => {
    const response = await fetch('/api/auth/register', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email, password, name,
        is_employer: isEmployer, username: username || null,
        accept_terms: true,
        accept_privacy: true,
        accept_pd_processing: true,
        accept_marketing: acceptMarketing,
      }),
    });
    if (!response.ok) {
      const err = await response.json();
      const detail = typeof err.detail === 'string'
        ? err.detail
        : Array.isArray(err.detail) && err.detail[0]?.msg
          ? err.detail[0].msg
          : 'Registration failed'
      throw new Error(detail);
    }
    return response.json();
  },

  checkUsernamePublic: async (username: string): Promise<{ available: boolean; error?: string } | null> => {
    try {
      const res = await fetch(`/api/auth/check-username-public?username=${encodeURIComponent(username)}`)
      if (!res.ok) return null
      return res.json()
    } catch { return null }
  },

  verify: async (email: string, code: string): Promise<{ access_token: string; refresh_token?: string }> => {
    const response = await fetch('/api/auth/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, code }),
    });
    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.detail || 'Verification failed');
    }
    return response.json();
  },

  resendCode: async (email: string): Promise<void> => {
    const response = await fetch('/api/auth/resend-code', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.detail || 'Failed to resend code');
    }
  },

  getHHOAuthUrl: async (): Promise<{ url: string }> => {
    const response = await fetch('/api/auth/hh/url');
    return response.json();
  },

  hhCallback: async (code: string, acceptMarketing: boolean = false): Promise<{
    access_token: string;
    refresh_token?: string;
    hh_access_token: string;
    resumes: { id: string; title: string; url: string }[];
    resumes_count: number;
  }> => {
    const response = await fetch('/api/auth/hh/callback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, accept_marketing: acceptMarketing }),
    });
    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.detail || 'HH auth failed');
    }
    return response.json();
  },

  hhImportResume: async (hhAccessToken: string, resumeId: string): Promise<UserProfile> => {
    const response = await fetch('/api/auth/hh/import-resume', {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ hh_access_token: hhAccessToken, resume_id: resumeId }),
    });
    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.detail || 'Resume import failed');
    }
    return response.json();
  },

  telegramCallback: async (data: Record<string, any>, acceptMarketing: boolean = false): Promise<{ access_token: string; refresh_token?: string }> => {
    const response = await fetch('/api/auth/telegram/callback', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...data, accept_marketing: acceptMarketing }),
    });
    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.detail || 'Telegram auth failed');
    }
    return response.json();
  },

  login: async (email: string, password: string): Promise<{ access_token: string; refresh_token?: string }> => {
    const response = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.detail || 'Login failed');
    }
    return response.json();
  },

  getMe: async (): Promise<UserProfile> => {
    const response = await fetch('/api/auth/me', { headers: getAuthHeaders() });
    if (!response.ok) throw new Error('Not authenticated');
    return response.json();
  },

  updateMe: async (data: Partial<UserProfile>): Promise<UserProfile> => {
    const response = await fetch('/api/auth/me', {
      method: 'PUT',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}))
      throw new Error(err.detail || 'Ошибка сохранения')
    }
    return response.json();
  },

  checkUsername: async (username: string): Promise<{ available: boolean; error?: string }> => {
    const response = await fetch(`/api/auth/check-username?username=${encodeURIComponent(username)}`, {
      headers: getAuthHeaders(),
    });
    return response.json();
  },

  uploadResume: async (file: File): Promise<UserProfile> => {
    const formData = new FormData();
    formData.append('file', file);
    const response = await fetch('/api/auth/resume', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: formData,
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.detail || 'Upload failed');
    }
    return response.json();
  },

  uploadAvatar: async (file: File): Promise<UserProfile> => {
    const formData = new FormData();
    formData.append('file', file);
    const response = await fetch('/api/auth/avatar', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: formData,
    });
    if (!response.ok) {
      const err = await response.json().catch(() => ({}));
      throw new Error(err.detail || 'Upload failed');
    }
    return response.json();
  },

  updateOnboarding: async (data: OnboardingData): Promise<UserProfile> => {
    const response = await fetch('/api/auth/onboarding', {
      method: 'PUT',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    return response.json();
  },

  getStats: async (direction?: string): Promise<DashboardStats> => {
    const params = direction ? `?direction=${encodeURIComponent(direction)}` : '';
    const response = await fetch(`/api/stats${params}`);
    return response.json();
  },

  globalSearch: async (q: string): Promise<{
    vacancies: { id: string; title: string; company: string; salary: string | null; area: string }[]
    skills: { name: string; count: number }[]
    people: { id: string; name: string; avatar_url: string | null; job_title: string | null; username: string | null }[]
    channels: { slug: string; name: string; description: string | null }[]
    messages: { type: string; message_id: number; channel_slug?: string; channel_name?: string; user_id?: string; sender_name: string; text: string; created_at: string | null }[]
    shop_products: { id: string; title: string; slug: string; price: number; avg_rating: number }[]
  }> => {
    const response = await fetch(`/api/search?q=${encodeURIComponent(q)}`, { headers: getAuthHeaders() });
    if (!response.ok) throw new Error('Search failed');
    return response.json();
  },

  getVacancies: async (params: {
    page?: number; limit?: number; search?: string;
    direction?: string; experience?: string; area?: string;
    salary_from?: number; salary_to?: number; skill?: string;
    has_salary?: boolean; sort_by?: string; source?: string;
  } = {}): Promise<{ data: Vacancy[]; total: number }> => {
    const searchParams = new URLSearchParams();
    if (params.page) searchParams.append('page', params.page.toString());
    if (params.limit) searchParams.append('limit', params.limit.toString());
    if (params.search) searchParams.append('search', params.search);
    if (params.direction) searchParams.append('direction', params.direction);
    if (params.experience) searchParams.append('experience', params.experience);
    if (params.area) searchParams.append('area', params.area);
    if (params.salary_from) searchParams.append('salary_from', params.salary_from.toString());
    if (params.salary_to) searchParams.append('salary_to', params.salary_to.toString());
    if (params.skill) searchParams.append('skill', params.skill);
    if (params.has_salary) searchParams.append('has_salary', 'true');
    if (params.sort_by) searchParams.append('sort_by', params.sort_by);
    if (params.source) searchParams.append('source', params.source);

    const response = await fetch(`/api/vacancies?${searchParams.toString()}`);
    return response.json();
  },

  getVacancyFilters: async (): Promise<{
    directions: { value: string; count: number }[];
    experiences: { value: string; count: number }[];
    areas: { value: string; count: number }[];
    skills: { value: string; count: number }[];
  }> => {
    const response = await fetch('/api/vacancies/filters');
    return response.json();
  },

  getVacancyDetail: async (id: string): Promise<VacancyDetail> => {
    const response = await fetch(`/api/vacancies/${id}`);
    if (!response.ok) throw new Error('Vacancy not found');
    return response.json();
  },

  getAnalyticsOverview: async (params: { direction?: string; experience?: string; area?: string } = {}): Promise<AnalyticsOverview> => {
    const sp = new URLSearchParams();
    if (params.direction) sp.append('direction', params.direction);
    if (params.experience) sp.append('experience', params.experience);
    if (params.area) sp.append('area', params.area);
    const qs = sp.toString();
    const response = await fetch(`/api/analytics/overview${qs ? '?' + qs : ''}`);
    return response.json();
  },

  getSkillGraph: async (): Promise<{
    nodes: { id: string; group: string; val: number }[];
    links: { source: string; target: string; weight: number }[]
  }> => {
    const response = await fetch('/api/analytics/skill-graph');
    return response.json();
  },

  getRecommendationsFromProfile: async (page = 1, limit = 20): Promise<{ vacancy: Vacancy; match_score: number; explanation: string }[]> => {
    const response = await fetch(`/api/recommendations?page=${page}&limit=${limit}`, { headers: getAuthHeaders() });
    if (!response.ok) throw new Error('Failed to get recommendations');
    return response.json();
  },

  getRecommendations: async (file: File, page = 1, limit = 20): Promise<{ vacancy: Vacancy; match_score: number; explanation: string }[]> => {
    const formData = new FormData();
    formData.append('file', file);
    const response = await fetch(`/api/recommendations?page=${page}&limit=${limit}`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: formData,
    });
    return response.json();
  },

  trackInteraction: async (vacancyId: string, action: 'view' | 'apply' | 'skip' | 'hide' | 'hide_direction') => {
    await fetch('/api/interactions', {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ vacancy_id: vacancyId, action }),
    }).catch(() => {})
  },

  getApplicationTracker: async () => {
    const response = await fetch('/api/interactions/tracker', { headers: getAuthHeaders() })
    return response.json()
  },

  getResumeViews: async (days = 30): Promise<{
    total: number
    chart: { date: string; count: number }[]
    views: { company: string; viewed_at: string }[]
  }> => {
    const response = await fetch(`/api/resume-views?days=${days}`, { headers: getAuthHeaders() })
    return response.json()
  },

  forgotPassword: async (email: string): Promise<{ message: string }> => {
    const response = await fetch('/api/auth/forgot-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email }),
    });
    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.detail || 'Failed to send reset email');
    }
    return response.json();
  },

  resetPassword: async (token: string, newPassword: string): Promise<{ message: string }> => {
    const response = await fetch('/api/auth/reset-password', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ token, new_password: newPassword }),
    });
    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.detail || 'Failed to reset password');
    }
    return response.json();
  },

  changePassword: async (currentPassword: string, newPassword: string): Promise<void> => {
    const response = await fetch('/api/auth/change-password', {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
    });
    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.detail || 'Failed to change password');
    }
  },

  deleteAccount: async (password: string): Promise<void> => {
    const response = await fetch('/api/auth/delete-account', {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    });
    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.detail || 'Failed to delete account');
    }
  },

  sendChatMessage: async (message: string, history: { role: string; content: string }[]): Promise<{ reply: string }> => {
    const response = await fetch('/api/chat', {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, history }),
    });
    if (!response.ok) throw new Error('Chat request failed');
    return response.json();
  },

  sendChatMessageStream: async (
    message: string,
    history: { role: string; content: string }[],
    onToken: (token: string) => void,
    signal?: AbortSignal,
  ): Promise<void> => {
    const response = await fetch('/api/chat/stream', {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, history }),
      signal,
    });
    if (!response.ok) throw new Error('Chat stream failed');
    const reader = response.body!.getReader();
    const decoder = new TextDecoder();
    let buffer = '';
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split('\n');
      buffer = lines.pop() || '';
      for (const line of lines) {
        if (line.startsWith('data: ')) {
          const data = line.slice(6);
          if (data === '[DONE]') return;
          try {
            onToken(JSON.parse(data));
          } catch {
            onToken(data);
          }
        }
      }
    }
  },

  // Favorites
  getFavoriteIds: async (): Promise<string[]> => {
    const response = await fetch('/api/favorites/ids', { headers: getAuthHeaders() });
    if (!response.ok) return [];
    return response.json();
  },

  getFavorites: async (): Promise<Vacancy[]> => {
    const response = await fetch('/api/favorites', { headers: getAuthHeaders() });
    if (!response.ok) return [];
    return response.json();
  },

  addFavorite: async (vacancyId: string): Promise<void> => {
    await fetch(`/api/favorites/${vacancyId}`, {
      method: 'POST',
      headers: getAuthHeaders(),
    });
  },

  removeFavorite: async (vacancyId: string): Promise<void> => {
    await fetch(`/api/favorites/${vacancyId}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
  },

  // Skill Gap
  getSkillGap: async (): Promise<any> => {
    const response = await fetch('/api/skill-gap', { headers: getAuthHeaders() });
    if (!response.ok) throw new Error('Failed to get skill gap');
    return response.json();
  },

  // Saved Searches
  getSavedSearches: async (): Promise<any[]> => {
    const response = await fetch('/api/saved-searches', { headers: getAuthHeaders() });
    if (!response.ok) throw new Error('Failed to get saved searches');
    return response.json();
  },

  createSavedSearch: async (name: string, filters: Record<string, any>, notify: boolean = false): Promise<any> => {
    const response = await fetch('/api/saved-searches', {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, filters, notify }),
    });
    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.detail || 'Failed to create saved search');
    }
    return response.json();
  },

  updateSavedSearch: async (id: number, data: { name?: string; filters?: Record<string, any>; notify?: boolean }): Promise<void> => {
    await fetch(`/api/saved-searches/${id}`, {
      method: 'PUT',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
  },

  deleteSavedSearch: async (id: number): Promise<void> => {
    await fetch(`/api/saved-searches/${id}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
  },

  markSavedSearchSeen: async (id: number): Promise<void> => {
    await fetch(`/api/saved-searches/${id}/mark-seen`, {
      method: 'POST',
      headers: getAuthHeaders(),
    });
  },

  getNotifications: async (viewedRecIds: string[] = []): Promise<{ id: string; type: string; title: string; description: string; time: string; url?: string }[]> => {
    const params = new URLSearchParams();
    if (viewedRecIds.length > 0) params.append('viewed_rec_ids', viewedRecIds.join(','));
    const response = await fetch(`/api/notifications?${params.toString()}`, { headers: getAuthHeaders() });
    if (!response.ok) return [];
    return response.json();
  },

  applyToVacancy: async (vacancyId: string): Promise<void> => {
    const response = await fetch(`/api/vacancies/${vacancyId}/apply`, {
      method: 'POST',
      headers: getAuthHeaders(),
    });
    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.detail || 'Failed to apply');
    }
  },

  // Invitations (candidate-facing)
  getMyInvitations: async (): Promise<any[]> => {
    const response = await fetch('/api/invitations', { headers: getAuthHeaders() });
    if (!response.ok) return [];
    return response.json();
  },

  getInvitationsUnreadCount: async (): Promise<{ pending: number; new_messages: number }> => {
    const response = await fetch('/api/invitations/unread-count', { headers: getAuthHeaders() });
    if (!response.ok) return { pending: 0, new_messages: 0 };
    return response.json();
  },

  acceptInvitation: async (id: number): Promise<void> => {
    await fetch(`/api/invitations/${id}/accept`, {
      method: 'PUT',
      headers: getAuthHeaders(),
    });
  },

  declineInvitation: async (id: number): Promise<void> => {
    await fetch(`/api/invitations/${id}/decline`, {
      method: 'PUT',
      headers: getAuthHeaders(),
    });
  },

  deleteInvitation: async (id: number): Promise<void> => {
    await fetch(`/api/invitations/${id}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
  },

  getInvitationMessages: async (invitationId: number): Promise<{ id: number; sender_id: string; sender_name: string; text: string; is_read: boolean; is_mine: boolean; created_at: string | null }[]> => {
    const response = await fetch(`/api/invitations/${invitationId}/messages`, { headers: getAuthHeaders() });
    if (!response.ok) return [];
    return response.json();
  },

  sendInvitationMessage: async (invitationId: number, text: string): Promise<{ id: number; sender_id: string; sender_name: string; text: string; is_mine: boolean; created_at: string | null }> => {
    const response = await fetch(`/api/invitations/${invitationId}/messages`, {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    if (!response.ok) throw new Error('Failed to send message');
    return response.json();
  },

  // Company Reviews
  getMyCompanies: async (): Promise<{ companies: { company: string; job_title: string }[]; hint?: string }> => {
    const response = await fetch('/api/company-reviews/my-companies', { headers: getAuthHeaders() });
    if (!response.ok) throw new Error('Failed to get companies');
    return response.json();
  },

  generateReviewQuestions: async (companyName: string, jobTitle: string): Promise<{ questions: string[] }> => {
    const response = await fetch('/api/company-reviews/generate-questions', {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ company_name: companyName, job_title: jobTitle }),
    });
    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.detail || 'Failed to generate questions');
    }
    return response.json();
  },

  submitReview: async (companyName: string, jobTitle: string, answers: { question: string; answer: string }[]): Promise<{ id: number; quality_score: number; is_valid: boolean }> => {
    const response = await fetch('/api/company-reviews/submit', {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ company_name: companyName, job_title: jobTitle, answers }),
    });
    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.detail || 'Failed to submit review');
    }
    return response.json();
  },

  getMyReviews: async (): Promise<{ id: number; company_name: string; job_title: string; quality_score: number; is_valid: boolean; created_at: string | null }[]> => {
    const response = await fetch('/api/company-reviews/my-reviews', { headers: getAuthHeaders() });
    if (!response.ok) return [];
    return response.json();
  },

  checkReviewAccess: async (): Promise<{ has_access: boolean; review_count: number }> => {
    const response = await fetch('/api/company-reviews/has-access', { headers: getAuthHeaders() });
    if (!response.ok) return { has_access: false, review_count: 0 };
    return response.json();
  },

  getCompanyAnalytics: async (company?: string): Promise<any> => {
    const params = company ? `?company=${encodeURIComponent(company)}` : '';
    const response = await fetch(`/api/company-reviews/analytics${params}`, { headers: getAuthHeaders() });
    if (!response.ok) {
      const err = await response.json();
      throw new Error(err.detail || 'No access');
    }
    return response.json();
  },

  deleteReview: async (id: number): Promise<void> => {
    await fetch(`/api/company-reviews/${id}`, { method: 'DELETE', headers: getAuthHeaders() });
  },

  // Channels
  getChannels: async (): Promise<ChannelInfo[]> => {
    const response = await fetch('/api/channels', { headers: getAuthHeaders() });
    if (!response.ok) throw new Error('Failed to get channels');
    return response.json();
  },

  markChannelRead: async (slug: string): Promise<void> => {
    await fetch(`/api/channels/${slug}/read`, {
      method: 'POST', headers: getAuthHeaders(),
    });
  },

  getChannelReadState: async (slug: string): Promise<{ last_read_message_id: number | null }> => {
    const response = await fetch(`/api/channels/${slug}/read-state`, { headers: getAuthHeaders() });
    if (!response.ok) return { last_read_message_id: null };
    return response.json();
  },

  searchChannelMembers: async (slug: string, q: string): Promise<ChannelMemberSuggestion[]> => {
    const response = await fetch(`/api/channels/${slug}/members/search?q=${encodeURIComponent(q)}`, {
      headers: getAuthHeaders(),
    });
    if (!response.ok) return [];
    return response.json();
  },

  getChannelMessages: async (slug: string, beforeId?: number, limit: number = 50, aroundId?: number): Promise<ChannelMessageData[]> => {
    const params = new URLSearchParams({ limit: limit.toString() });
    if (beforeId) params.append('before_id', beforeId.toString());
    if (aroundId) params.append('around_id', aroundId.toString());
    const response = await fetch(`/api/channels/${slug}/messages?${params}`, { headers: getAuthHeaders() });
    if (!response.ok) throw new Error('Failed to get messages');
    return response.json();
  },

  searchChannelMessagesByTag: async (slug: string, tag: string): Promise<ChannelMessageData[]> => {
    const params = new URLSearchParams({ tag, limit: '100' });
    const response = await fetch(`/api/channels/${slug}/messages?${params}`, { headers: getAuthHeaders() });
    if (!response.ok) throw new Error('Failed to search messages');
    return response.json();
  },

  neuroLawyerChat: (message: string, history: { role: string; content: string }[]): Promise<Response> =>
    fetch('/api/neuro-lawyer/chat', {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ message, history }),
    }),

  neuroLawyerChatWithFile: (message: string, history: { role: string; content: string }[], file: File): Promise<Response> => {
    const fd = new FormData()
    fd.append('message', message)
    fd.append('history', JSON.stringify(history))
    fd.append('file', file)
    return fetch('/api/neuro-lawyer/chat-with-file', {
      method: 'POST',
      headers: getAuthHeaders(),
      body: fd,
    })
  },

  sendChannelMessage: async (slug: string, text: string, replyToId?: number): Promise<ChannelMessageData> => {
    const response = await fetch(`/api/channels/${slug}/messages`, {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, reply_to_id: replyToId }),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new Error(data?.detail || 'Failed to send message');
    }
    return response.json();
  },

  uploadChannelFile: async (slug: string, file: File, text?: string, replyToId?: number): Promise<ChannelMessageData> => {
    const formData = new FormData();
    formData.append('file', file);
    if (text) formData.append('text', text);
    if (replyToId) formData.append('reply_to_id', replyToId.toString());
    const response = await fetch(`/api/channels/${slug}/messages/upload`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: formData,
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new Error(data?.detail || 'Failed to upload file');
    }
    return response.json();
  },

  addChannelReaction: async (messageId: number, emoji: string): Promise<void> => {
    await fetch(`/api/channels/messages/${messageId}/reactions`, {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ emoji }),
    });
  },

  removeChannelReaction: async (messageId: number, emoji: string): Promise<void> => {
    await fetch(`/api/channels/messages/${messageId}/reactions/${encodeURIComponent(emoji)}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
  },

  deleteChannelMessage: async (messageId: number): Promise<void> => {
    await fetch(`/api/channels/messages/${messageId}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
  },

  votePoll: async (messageId: number, options: number[]): Promise<{ votes: Record<number, number>; myVotes: number[]; total: number }> => {
    const res = await fetch(`/api/channels/messages/${messageId}/poll-vote`, {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ options }),
    })
    return res.json()
  },

  getPollResults: async (messageId: number): Promise<{ votes: Record<number, number>; myVotes: number[]; total: number }> => {
    const res = await fetch(`/api/channels/messages/${messageId}/poll-results`, { headers: getAuthHeaders() })
    return res.json()
  },

  retractPollVote: async (messageId: number): Promise<void> => {
    const res = await fetch(`/api/channels/messages/${messageId}/poll-retract`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    })
    if (!res.ok) throw new Error('Failed to retract vote')
  },

  searchChannelMessages: async (slug: string, query: string): Promise<ChannelMessageData[]> => {
    const res = await fetch(`/api/channels/${slug}/search?q=${encodeURIComponent(query)}`, { headers: getAuthHeaders() })
    if (!res.ok) return []
    return res.json()
  },

  getChannelMute: async (slug: string): Promise<{ muted: boolean }> => {
    const res = await fetch(`/api/channels/${slug}/mute`, { headers: getAuthHeaders() })
    return res.json()
  },

  setChannelMute: async (slug: string, muted: boolean): Promise<{ muted: boolean }> => {
    const res = await fetch(`/api/channels/${slug}/mute`, {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ muted }),
    })
    return res.json()
  },

  getChannelBroadcastToken: async (slug: string): Promise<{ token: string; room: string; url: string }> => {
    const res = await fetch(`/api/channels/${slug}/broadcast-token`, { headers: getAuthHeaders() })
    if (!res.ok) {
      const data = await res.json().catch(() => ({ detail: 'Broadcast error' }))
      throw new Error(data.detail || 'Broadcast error')
    }
    return res.json()
  },

  scheduleBroadcast: async (slug: string, title: string, scheduledAt: string): Promise<{ id: number; title: string; scheduled_at: string }> => {
    const res = await fetch(`/api/channels/${slug}/broadcast-schedule`, {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, scheduled_at: scheduledAt }),
    })
    return res.json()
  },

  getScheduledBroadcasts: async (slug: string): Promise<{ id: number; title: string; scheduled_at: string; user_name: string }[]> => {
    const res = await fetch(`/api/channels/${slug}/broadcast-schedule`, { headers: getAuthHeaders() })
    if (!res.ok) return []
    return res.json()
  },

  deleteScheduledBroadcast: async (slug: string, broadcastId: number): Promise<void> => {
    await fetch(`/api/channels/${slug}/broadcast-schedule/${broadcastId}`, { method: 'DELETE', headers: getAuthHeaders() })
  },

  getBroadcastBlock: async (slug: string): Promise<{ blocked: boolean; reason: string | null }> => {
    const res = await fetch(`/api/channels/${slug}/broadcast-block`, { headers: getAuthHeaders() })
    return res.json()
  },

  // ── Live Stream ──

  startLiveStream: async (slug: string, title: string, sourceType: 'device' | 'rtmp' = 'device') => {
    const res = await fetch(`/api/channels/${slug}/live-stream/start`, {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ title, source_type: sourceType }),
    })
    if (!res.ok) {
      const d = await res.json().catch(() => ({ detail: 'Failed to start stream' }))
      throw new Error(d.detail || 'Failed')
    }
    return res.json()
  },

  endLiveStream: async (slug: string) => {
    const res = await fetch(`/api/channels/${slug}/live-stream/end`, {
      method: 'POST', headers: getAuthHeaders(),
    })
    if (!res.ok) throw new Error('Failed to end stream')
    return res.json()
  },

  getLiveStreamToken: async (slug: string): Promise<{
    token: string; room: string; url: string; is_host: boolean; session_id: number
  }> => {
    const res = await fetch(`/api/channels/${slug}/live-stream/token`, { headers: getAuthHeaders() })
    if (!res.ok) throw new Error('No active stream')
    return res.json()
  },

  getLiveStreamStatus: async (slug: string): Promise<{
    active: boolean; session: LiveStreamSession | null
  }> => {
    const res = await fetch(`/api/channels/${slug}/live-stream/status`, { headers: getAuthHeaders() })
    if (!res.ok) return { active: false, session: null }
    return res.json()
  },

  isChannelAdmin: async (slug: string): Promise<boolean> => {
    const res = await fetch(`/api/channels/${slug}/is-channel-admin`, { headers: getAuthHeaders() })
    if (!res.ok) return false
    const data = await res.json()
    return data.is_channel_admin === true
  },

  promoteSpeaker: async (slug: string, sessionId: number, userId: string) => {
    await fetch(`/api/channels/${slug}/live-stream/${sessionId}/promote?user_id=${userId}`, {
      method: 'POST', headers: getAuthHeaders(),
    })
  },

  demoteSpeaker: async (slug: string, sessionId: number, userId: string) => {
    await fetch(`/api/channels/${slug}/live-stream/${sessionId}/demote?user_id=${userId}`, {
      method: 'POST', headers: getAuthHeaders(),
    })
  },

  updateLiveViewerCount: async (slug: string, count: number) => {
    await fetch(`/api/channels/${slug}/live-stream/viewer-update?count=${count}`, {
      method: 'POST', headers: getAuthHeaders(),
    })
  },

  getLiveStreamHistory: async (slug: string) => {
    const res = await fetch(`/api/channels/${slug}/live-stream/history`, { headers: getAuthHeaders() })
    if (!res.ok) return []
    return res.json()
  },

  checkChannelMessage: async (text: string): Promise<boolean> => {
    try {
      const response = await fetch('/api/channels/check', {
        method: 'POST',
        headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
        body: JSON.stringify({ text }),
      });
      if (!response.ok) return true;
      const data = await response.json();
      return data.ok;
    } catch {
      return true;
    }
  },

  uploadVoiceMessage: async (slug: string, audioBlob: Blob, duration: number, waveformData: number[], replyToId?: number): Promise<ChannelMessageData> => {
    const formData = new FormData();
    const ext = audioBlob.type.includes('mp4') ? 'mp4' : 'webm';
    formData.append('file', audioBlob, `voice.${ext}`);
    formData.append('message_type', 'voice');
    formData.append('duration', duration.toString());
    formData.append('waveform_data', JSON.stringify(waveformData));
    if (replyToId) formData.append('reply_to_id', replyToId.toString());
    const response = await fetch(`/api/channels/${slug}/messages/upload`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: formData,
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      const detail = typeof data?.detail === 'string' ? data.detail : Array.isArray(data?.detail) ? data.detail[0]?.msg : null;
      throw new Error(detail || `Failed to send voice message (HTTP ${response.status})`);
    }
    return response.json();
  },

  uploadVideoNote: async (slug: string, videoBlob: Blob, duration: number, thumbnailDataUrl: string, replyToId?: number): Promise<ChannelMessageData> => {
    const formData = new FormData();
    const ext = videoBlob.type.includes('mp4') ? 'mp4' : 'webm';
    formData.append('file', videoBlob, `videonote.${ext}`);
    formData.append('message_type', 'video_note');
    formData.append('duration', duration.toString());
    if (replyToId) formData.append('reply_to_id', replyToId.toString());
    if (thumbnailDataUrl) {
      formData.append('thumbnail', dataUrlToBlob(thumbnailDataUrl), 'thumb.jpg');
    }
    const response = await fetch(`/api/channels/${slug}/messages/upload`, {
      method: 'POST',
      headers: getAuthHeaders(),
      body: formData,
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      const detail = typeof data?.detail === 'string' ? data.detail : Array.isArray(data?.detail) ? data.detail[0]?.msg : null;
      throw new Error(detail || `Failed to send video note (HTTP ${response.status})`);
    }
    return response.json();
  },

  transcribeMessage: async (messageId: number): Promise<string> => {
    const response = await fetch(`/api/channels/messages/${messageId}/transcribe`, {
      method: 'POST',
      headers: getAuthHeaders(),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new Error(data?.detail || 'Transcription failed');
    }
    const data = await response.json();
    return data.transcription;
  },

  editChannelMessage: async (messageId: number, text: string): Promise<{ ok: boolean; text: string }> => {
    const response = await fetch(`/api/channels/messages/${messageId}`, {
      method: 'PUT',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ text }),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new Error(data?.detail || 'Failed to edit message');
    }
    return response.json();
  },

  translateMessage: async (messageId: number, targetLang: string = 'en'): Promise<{ translated_text: string; transcription: string | null }> => {
    const response = await fetch(`/api/channels/messages/${messageId}/translate`, {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ target_lang: targetLang }),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new Error(data?.detail || 'Translation failed');
    }
    return response.json();
  },

  // Direct Messages
  getDMConversations: async (): Promise<DMConversation[]> => {
    const response = await fetch('/api/dm/conversations', { headers: getAuthHeaders() });
    if (!response.ok) throw new Error('Failed to get conversations');
    return response.json();
  },

  deleteDMConversation: async (conversationId: number, forAll: boolean): Promise<void> => {
    const response = await fetch(`/api/dm/conversations/${conversationId}/delete`, {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ for_all: forAll }),
    });
    if (!response.ok) throw new Error('Failed to delete conversation');
  },

  searchDMUsers: async (query: string): Promise<DMSearchUser[]> => {
    const response = await fetch(`/api/dm/search-users?q=${encodeURIComponent(query)}`, { headers: getAuthHeaders() });
    if (!response.ok) throw new Error('Failed to search users');
    return response.json();
  },

  getDMMessages: async (userId: string, beforeId?: number, aroundId?: number): Promise<DMMessage[]> => {
    const params = new URLSearchParams({ limit: '50' });
    if (beforeId) params.append('before_id', beforeId.toString());
    if (aroundId) params.append('around_id', aroundId.toString());
    const response = await fetch(`/api/dm/messages/${userId}?${params}`, { headers: getAuthHeaders() });
    if (!response.ok) throw new Error('Failed to get messages');
    return response.json();
  },

  sendDMMessage: async (userId: string, text: string, replyToId?: number): Promise<DMMessage> => {
    const response = await fetch(`/api/dm/messages/${userId}`, {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, reply_to_id: replyToId }),
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new Error(data?.detail || 'Failed to send message');
    }
    return response.json();
  },

  uploadDMFile: async (userId: string, file: File, text?: string, replyToId?: number): Promise<DMMessage> => {
    const formData = new FormData();
    formData.append('file', file);
    if (text) formData.append('text', text);
    if (replyToId) formData.append('reply_to_id', replyToId.toString());
    const response = await fetch(`/api/dm/messages/${userId}/upload`, {
      method: 'POST', headers: getAuthHeaders(), body: formData,
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new Error(data?.detail || 'Failed to upload file');
    }
    return response.json();
  },

  uploadDMVoice: async (userId: string, audioBlob: Blob, duration: number, waveformData: number[], replyToId?: number): Promise<DMMessage> => {
    const formData = new FormData();
    formData.append('file', audioBlob, 'voice.webm');
    formData.append('message_type', 'voice');
    formData.append('duration', duration.toString());
    formData.append('waveform_data', JSON.stringify(waveformData));
    if (replyToId) formData.append('reply_to_id', replyToId.toString());
    const response = await fetch(`/api/dm/messages/${userId}/upload`, {
      method: 'POST', headers: getAuthHeaders(), body: formData,
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new Error(data?.detail || 'Failed to send voice message');
    }
    return response.json();
  },

  uploadDMVideoNote: async (userId: string, videoBlob: Blob, duration: number, thumbnailDataUrl: string, replyToId?: number): Promise<DMMessage> => {
    const formData = new FormData();
    formData.append('file', videoBlob, 'videonote.webm');
    formData.append('message_type', 'video_note');
    formData.append('duration', duration.toString());
    if (replyToId) formData.append('reply_to_id', replyToId.toString());
    if (thumbnailDataUrl) {
      formData.append('thumbnail', dataUrlToBlob(thumbnailDataUrl), 'thumb.jpg');
    }
    const response = await fetch(`/api/dm/messages/${userId}/upload`, {
      method: 'POST', headers: getAuthHeaders(), body: formData,
    });
    if (!response.ok) {
      const data = await response.json().catch(() => null);
      throw new Error(data?.detail || 'Failed to send video note');
    }
    return response.json();
  },

  deleteDMMessage: async (messageId: number): Promise<void> => {
    await fetch(`/api/dm/messages/${messageId}`, { method: 'DELETE', headers: getAuthHeaders() });
  },

  markDMRead: async (userId: string): Promise<void> => {
    await fetch(`/api/dm/messages/${userId}/read`, { method: 'POST', headers: getAuthHeaders() });
  },

  addDMReaction: async (messageId: number, emoji: string): Promise<void> => {
    await fetch(`/api/dm/messages/${messageId}/reactions`, {
      method: 'POST', headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ emoji }),
    });
  },

  removeDMReaction: async (messageId: number, emoji: string): Promise<void> => {
    await fetch(`/api/dm/messages/${messageId}/reactions/${encodeURIComponent(emoji)}`, {
      method: 'DELETE', headers: getAuthHeaders(),
    });
  },

  transcribeDMMessage: async (messageId: number): Promise<string> => {
    const response = await fetch(`/api/dm/messages/${messageId}/transcribe`, {
      method: 'POST', headers: getAuthHeaders(),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data?.detail || 'Transcription failed');
    return data.transcription;
  },

  translateDMMessage: async (messageId: number, targetLang: string = 'en'): Promise<{ translated_text: string; transcription: string | null }> => {
    const response = await fetch(`/api/dm/messages/${messageId}/translate`, {
      method: 'POST', headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ target_lang: targetLang }),
    });
    const data = await response.json();
    if (!response.ok) throw new Error(data?.detail || 'Translation failed');
    return data;
  },

  // ── Calendar ──
  async getCalendarEvents(start?: string, end?: string): Promise<CalendarEvent[]> {
    const params = new URLSearchParams()
    if (start) params.append('start', start)
    if (end) params.append('end', end)
    const qs = params.toString()
    const r = await fetch(`/api/calendar/events${qs ? '?' + qs : ''}`, { headers: getAuthHeaders() })
    if (!r.ok) throw new Error('Failed to load events')
    return r.json()
  },
  async createCalendarEvent(data: Partial<CalendarEvent> & { create_meeting?: boolean }): Promise<CalendarEvent> {
    const r = await fetch('/api/calendar/events', { method: 'POST', headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
    const res = await r.json()
    if (!r.ok) throw new Error(res?.detail || 'Failed')
    return res
  },
  async updateCalendarEvent(id: number, data: Partial<CalendarEvent>): Promise<CalendarEvent> {
    const r = await fetch(`/api/calendar/events/${id}`, { method: 'PUT', headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' }, body: JSON.stringify(data) })
    const res = await r.json()
    if (!r.ok) throw new Error(res?.detail || 'Failed')
    return res
  },
  async deleteCalendarEvent(id: number): Promise<void> {
    const r = await fetch(`/api/calendar/events/${id}`, { method: 'DELETE', headers: getAuthHeaders() })
    if (!r.ok) throw new Error('Failed')
  },
  async createInstantMeeting(): Promise<{ room_id: string; title: string }> {
    const r = await fetch('/api/calendar/meetings', { method: 'POST', headers: getAuthHeaders() })
    const res = await r.json()
    if (!r.ok) throw new Error(res?.detail || 'Failed')
    return res
  },
  async getMeeting(roomId: string) {
    const r = await fetch(`/api/calendar/meetings/${roomId}`)
    const res = await r.json()
    if (!r.ok) throw new Error(res?.detail || 'Failed')
    return res
  },
  async getIcalToken(): Promise<{ token: string }> {
    const r = await fetch('/api/calendar/ical-token', { headers: getAuthHeaders() })
    const res = await r.json()
    if (!r.ok) throw new Error(res?.detail || 'Failed')
    return res
  },
  async getIntegrations(): Promise<CalendarIntegration[]> {
    const r = await fetch('/api/calendar/integrations', { headers: getAuthHeaders() })
    const res = await r.json()
    if (!r.ok) throw new Error(res?.detail || 'Failed')
    return res
  },
  async toggleIntegration(provider: string, enabled: boolean, externalCalendarId?: string): Promise<void> {
    const r = await fetch('/api/calendar/integrations', {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ provider, enabled, external_calendar_id: externalCalendarId }),
    })
    if (!r.ok) { const res = await r.json(); throw new Error(res?.detail || 'Failed') }
  },
  async removeIntegration(provider: string): Promise<void> {
    const r = await fetch(`/api/calendar/integrations/${provider}`, { method: 'DELETE', headers: getAuthHeaders() })
    if (!r.ok) throw new Error('Failed')
  },
  async getWebhooks(): Promise<Webhook[]> {
    const r = await fetch('/api/calendar/webhooks', { headers: getAuthHeaders() })
    const res = await r.json()
    if (!r.ok) throw new Error(res?.detail || 'Failed')
    return res
  },
  async createWebhook(url: string, events?: string[]): Promise<Webhook> {
    const r = await fetch('/api/calendar/webhooks', {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ url, events }),
    })
    const res = await r.json()
    if (!r.ok) throw new Error(res?.detail || 'Failed')
    return res
  },
  async deleteWebhook(id: string): Promise<void> {
    const r = await fetch(`/api/calendar/webhooks/${id}`, { method: 'DELETE', headers: getAuthHeaders() })
    if (!r.ok) throw new Error('Failed')
  },
  async testWebhook(id: string): Promise<{ ok: boolean; status_code?: number; error?: string }> {
    const r = await fetch(`/api/calendar/webhooks/test/${id}`, { method: 'POST', headers: getAuthHeaders() })
    return r.json()
  },
}

export interface Webhook {
  id: string
  url: string
  secret: string
  events: string[]
  is_active: boolean
  created_at?: string
}

export interface CalendarIntegration {
  id: string
  provider: string
  enabled: boolean
  external_calendar_id?: string
  last_synced_at?: string
}

export interface CalendarEvent {
  id: number
  title: string
  description?: string
  start_at: string
  end_at: string
  location?: string
  color: string
  event_type: string
  meeting_room_id?: string
  participants: string[]
  reminders: number[]
  is_cancelled: boolean
  is_owner: boolean
  owner_id: string
  created_at: string
}

// ---------------------------------------------------------------------------
// Interview Trainer types
// ---------------------------------------------------------------------------

export interface InterviewSession {
  id: string
  direction: string
  language: string
  status: 'created' | 'active' | 'completed' | 'cancelled'
  questions_count: number
  duration_seconds: number | null
  overall_score: number | null
  feedback: InterviewFeedback | null
  created_at: string
  started_at: string | null
  ended_at: string | null
}

export interface SkillScore {
  name: string
  score: number
}

export interface InterviewFeedback {
  overall_level: string
  overall_score: number
  summary: string
  strengths: string[]
  weaknesses: string[]
  recommendations: string[]
  skill_scores: SkillScore[]
  voice_feedback: string
}

export interface RealtimeTokenResponse {
  session_id: string
  ephemeral_token: string
  model: string
  instructions: string
}

export interface TranscriptMessage {
  role: 'interviewer' | 'candidate'
  content: string
  timestamp?: string
}

export const interviewApi = {
  async createSession(direction: string, language: string): Promise<InterviewSession> {
    const r = await fetch('/api/interview/sessions', {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ direction, language }),
    })
    if (!r.ok) throw new Error('Failed to create session')
    return r.json()
  },

  async listSessions(): Promise<{ sessions: InterviewSession[]; total: number }> {
    const r = await fetch('/api/interview/sessions', { headers: getAuthHeaders() })
    if (!r.ok) throw new Error('Failed to load sessions')
    return r.json()
  },

  async getSession(id: string): Promise<InterviewSession> {
    const r = await fetch(`/api/interview/sessions/${id}`, { headers: getAuthHeaders() })
    if (!r.ok) throw new Error('Session not found')
    return r.json()
  },

  async getRealtimeToken(sessionId: string): Promise<RealtimeTokenResponse> {
    const r = await fetch(`/api/interview/sessions/${sessionId}/realtime-token`, {
      method: 'POST',
      headers: getAuthHeaders(),
    })
    if (!r.ok) throw new Error('Failed to get realtime token')
    return r.json()
  },

  async saveTranscript(
    sessionId: string,
    messages: TranscriptMessage[],
    questionsCount: number
  ): Promise<void> {
    await fetch(`/api/interview/sessions/${sessionId}/save-transcript`, {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages, questions_count: questionsCount }),
    })
  },

  async completeSession(
    sessionId: string,
    messages: TranscriptMessage[],
    questionsCount: number,
    durationSeconds: number
  ): Promise<InterviewSession> {
    const r = await fetch(`/api/interview/sessions/${sessionId}/complete`, {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({
        messages,
        questions_count: questionsCount,
        duration_seconds: durationSeconds,
      }),
    })
    if (!r.ok) throw new Error('Failed to complete session')
    return r.json()
  },

  async cancelSession(sessionId: string): Promise<void> {
    await fetch(`/api/interview/sessions/${sessionId}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    })
  },

  async downloadReport(sessionId: string): Promise<void> {
    const r = await fetch(`/api/interview/sessions/${sessionId}/report`, {
      headers: getAuthHeaders(),
    })
    if (!r.ok) throw new Error('Failed to download report')
    const blob = await r.blob()
    const url = URL.createObjectURL(blob)
    const a = document.createElement('a')
    a.href = url
    a.download = `interview_report_${sessionId.slice(0, 8)}.pdf`
    a.click()
    URL.revokeObjectURL(url)
  },
}

// ---------------------------------------------------------------------------
// Sandbox / Live Coding
// ---------------------------------------------------------------------------

export interface CodingProblem {
  id: string
  title: string
  title_ru: string
  difficulty: 'Easy' | 'Medium' | 'Hard'
  category: string
  tags: string[]
  description_en: string
  description_ru: string
  examples: { input: string; output: string; explanation?: string }[]
  constraints_en: string[]
  starter_code: string
  sandbox: boolean
}

export interface TestResult {
  index: number
  passed: boolean
  result?: unknown
  expected?: unknown
  error?: string
  elapsed_ms: number
}

export interface RunCodeResponse {
  status: 'passed' | 'failed' | 'error'
  passed?: number
  total?: number
  error?: string
  test_results: TestResult[]
}

export const pushApi = {
  async getVapidPublicKey(): Promise<{ public_key: string }> {
    const r = await fetch('/api/push/vapid-public-key')
    return r.json()
  },

  async subscribe(subscription: PushSubscriptionJSON): Promise<void> {
    await fetch('/api/push/subscribe', {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: subscription.endpoint, keys: subscription.keys }),
    })
  },

  async unsubscribe(subscription: PushSubscriptionJSON): Promise<void> {
    await fetch('/api/push/unsubscribe', {
      method: 'DELETE',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ endpoint: subscription.endpoint, keys: subscription.keys }),
    })
  },
}

export const sandboxApi = {
  async getProblem(problemId: string): Promise<CodingProblem> {
    const r = await fetch(`/api/sandbox/problems/${problemId}`, { headers: getAuthHeaders() })
    if (!r.ok) throw new Error('Problem not found')
    return r.json()
  },

  async runCode(problemId: string, code: string): Promise<RunCodeResponse> {
    const r = await fetch('/api/sandbox/run', {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ problem_id: problemId, code }),
    })
    if (!r.ok) throw new Error('Failed to run code')
    return r.json()
  },

  async initPayment(plan: 'pro' | 'annual'): Promise<{ payment_url: string; order_id: string }> {
    const r = await fetch('/api/payments/init', {
      method: 'POST',
      headers: { ...getAuthHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify({ plan }),
    })
    if (!r.ok) {
      const err = await r.json()
      throw new Error(err?.detail?.message || err?.detail || 'Payment init failed')
    }
    return r.json()
  },
}
