/**
 * LMS extension API client: grader, git tasks, peer-review, plagiarism,
 * step versions (A/B), media library, threaded review comments, analytics.
 *
 * Shares auth headers with `learnApi.ts` — kept as a separate module to
 * avoid bloating the original file beyond doctor's long-file threshold.
 */

function getAuthHeaders(): Record<string, string> {
  const token = localStorage.getItem('auth_token') ?? ''
  return token ? { Authorization: `Bearer ${token}` } : {}
}

function jsonHeaders(): Record<string, string> {
  return { 'Content-Type': 'application/json', ...getAuthHeaders() }
}

async function _req<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init)
  if (!res.ok) {
    let detail = `${res.status}`
    try {
      const body = (await res.json()) as { detail?: unknown }
      detail = typeof body.detail === 'string'
        ? body.detail : JSON.stringify(body.detail)
    } catch {
      /* noop */
    }
    throw new Error(detail)
  }
  return (await res.json()) as T
}

export interface GraderJob {
  id: number
  submission_id: number
  language: string
  status: 'queued' | 'running' | 'done' | 'error'
  stdout: string | null
  stderr: string | null
  exit_code: number | null
  runtime_ms: number | null
  verdict: { passed?: boolean; reason?: string } | null
  queued_at: string
  finished_at: string | null
}

export interface GitRepoInfo {
  repo_id: number
  clone_url: string
  default_branch: string
  instructions: string | null
}

export interface GitVerifyResult {
  ok: boolean
  checks: Array<{ check: string; ok: boolean } & Record<string, unknown>>
  hint: string | null
}

export interface PeerAssignment {
  id: number
  submission_id: number
  step_id: number
  step_title: string
  status: string
  due_at: string | null
  assigned_at: string
  submitted_at: string | null
  overall_score: number | null
}

export interface PlagiarismFlag {
  id: number
  step_id: number
  submission_a_id: number
  submission_b_id: number
  user_a_id: string
  user_b_id: string
  similarity: number
  reviewed: boolean
  created_at: string
}

export interface StepVersion {
  id: number
  step_id: number
  label: string
  content: Record<string, unknown>
  weight: number
  is_control: boolean
  is_active: boolean
  created_at: string
}

export interface VersionMetrics {
  version_id: number
  label: string
  weight: number
  users_exposed: number
  users_completed: number
  avg_score: number | null
  completion_rate: number
}

export interface MediaItem {
  id: number
  course_id: number
  s3_key: string
  url: string
  mime_type: string
  byte_size: number
  filename: string
  alt: string | null
  width: number | null
  height: number | null
  created_at: string
}

export interface ReviewComment {
  id: number
  submission_id: number
  author_id: string | null
  author_name: string | null
  parent_id: number | null
  file_path: string | null
  line_number: number | null
  cell_index: number | null
  body: string
  resolved_at: string | null
  created_at: string
}

export interface FunnelPoint {
  step_id: number
  step_title: string
  step_type: string
  enrolled: number
  started: number
  completed: number
  avg_attempts: number
  avg_minutes: number | null
}

export interface CourseAnalytics {
  course_id: number
  course_slug: string
  enrollments_total: number
  enrollments_active: number
  enrollments_completed: number
  completion_rate: number
  funnel: FunnelPoint[]
  plagiarism_flags: number
  avg_time_to_complete_days: number | null
}

export const learnExtApi = {
  gradeSubmit: (
    stepId: number, code: string, language: 'python' | 'sql' = 'python',
    stdin: string | null = null,
  ): Promise<{ job_id: number; submission_id: number }> =>
    _req(`/api/learn/steps/${stepId}/grade`, {
      method: 'POST', headers: jsonHeaders(),
      body: JSON.stringify({ code, language, stdin }),
    }),

  gradeStatus: (jobId: number): Promise<GraderJob> =>
    _req(`/api/learn/grader/${jobId}`, { headers: getAuthHeaders() }),

  gitInit: (stepId: number): Promise<GitRepoInfo> =>
    _req(`/api/learn/steps/${stepId}/git/init`, {
      method: 'POST', headers: getAuthHeaders(),
    }),

  gitVerify: (stepId: number): Promise<GitVerifyResult> =>
    _req(`/api/learn/steps/${stepId}/git/verify`, {
      method: 'POST', headers: getAuthHeaders(),
    }),

  gitReset: (stepId: number): Promise<{ ok: boolean }> =>
    _req(`/api/learn/steps/${stepId}/git/reset`, {
      method: 'POST', headers: getAuthHeaders(),
    }),

  peerQueue: (): Promise<PeerAssignment[]> =>
    _req('/api/learn/peer/queue', { headers: getAuthHeaders() }),

  peerSubmit: (
    assignmentId: number, rubricScores: Record<string, number>,
    feedback: string,
  ): Promise<{ id: number; overall_score: number; status: string }> =>
    _req(`/api/learn/peer/${assignmentId}/review`, {
      method: 'POST', headers: jsonHeaders(),
      body: JSON.stringify({ rubric_scores: rubricScores, feedback }),
    }),

  peerDistribute: (submissionId: number, reviewers = 3): Promise<{ assignment_ids: number[] }> =>
    _req(`/api/learn/submissions/${submissionId}/peer/distribute?reviewers=${reviewers}`, {
      method: 'POST', headers: getAuthHeaders(),
    }),

  plagiarismForCourse: (slug: string): Promise<PlagiarismFlag[]> =>
    _req(`/api/learn/courses/${slug}/plagiarism`, { headers: getAuthHeaders() }),

  plagiarismScan: (submissionId: number, language = 'python'): Promise<Array<{
    submission_id: number; similarity: number
  }>> =>
    _req(
      `/api/learn/submissions/${submissionId}/plagiarism/scan?language=${language}`,
      { method: 'POST', headers: getAuthHeaders() },
    ),

  listVersions: (stepId: number): Promise<StepVersion[]> =>
    _req(`/api/learn/author/steps/${stepId}/versions`, {
      headers: getAuthHeaders(),
    }),

  createVersion: (
    stepId: number, label: string, content: Record<string, unknown>,
    weight = 100, isControl = false,
  ): Promise<StepVersion> =>
    _req(`/api/learn/author/steps/${stepId}/versions`, {
      method: 'POST', headers: jsonHeaders(),
      body: JSON.stringify({ label, content, weight, is_control: isControl }),
    }),

  archiveVersion: (versionId: number): Promise<{ ok: boolean }> =>
    _req(`/api/learn/author/versions/${versionId}/archive`, {
      method: 'POST', headers: getAuthHeaders(),
    }),

  setVersionWeight: (versionId: number, weight: number): Promise<{ ok: boolean }> =>
    _req(`/api/learn/author/versions/${versionId}/weight?weight=${weight}`, {
      method: 'POST', headers: getAuthHeaders(),
    }),

  versionMetrics: (stepId: number): Promise<VersionMetrics[]> =>
    _req(`/api/learn/author/steps/${stepId}/versions/metrics`, {
      headers: getAuthHeaders(),
    }),

  getStepVariant: (stepId: number): Promise<{
    version_id: number | null; label: string
    content: Record<string, unknown> | null
  }> =>
    _req(`/api/learn/steps/${stepId}/variant`, { headers: getAuthHeaders() }),

  listMedia: (slug: string): Promise<MediaItem[]> =>
    _req(`/api/learn/author/courses/${slug}/media`, { headers: getAuthHeaders() }),

  uploadMedia: async (slug: string, file: File, alt = ''): Promise<MediaItem> => {
    const form = new FormData()
    form.append('file', file)
    if (alt) form.append('alt', alt)
    return _req(`/api/learn/author/courses/${slug}/media`, {
      method: 'POST', headers: getAuthHeaders(), body: form,
    })
  },

  deleteMedia: (slug: string, mediaId: number): Promise<{ ok: boolean }> =>
    _req(`/api/learn/author/courses/${slug}/media/${mediaId}`, {
      method: 'DELETE', headers: getAuthHeaders(),
    }),

  listComments: (submissionId: number): Promise<ReviewComment[]> =>
    _req(`/api/learn/submissions/${submissionId}/comments`, {
      headers: getAuthHeaders(),
    }),

  addComment: (
    submissionId: number, body: string,
    opts: Partial<Pick<ReviewComment, 'file_path' | 'line_number' | 'cell_index' | 'parent_id'>> = {},
  ): Promise<ReviewComment> =>
    _req(`/api/learn/submissions/${submissionId}/comments`, {
      method: 'POST', headers: jsonHeaders(),
      body: JSON.stringify({ body, ...opts }),
    }),

  resolveComment: (commentId: number): Promise<ReviewComment> =>
    _req(`/api/learn/comments/${commentId}/resolve`, {
      method: 'POST', headers: getAuthHeaders(),
    }),

  courseAnalytics: (slug: string): Promise<CourseAnalytics> =>
    _req(`/api/learn/author/courses/${slug}/analytics`, {
      headers: getAuthHeaders(),
    }),
}
