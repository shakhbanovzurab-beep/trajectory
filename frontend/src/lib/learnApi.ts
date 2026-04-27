/**
 * LMS API client. Uses the existing authFetch interceptor for refresh-token
 * rotation, so each call just adds the Authorization header.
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
      detail = typeof body.detail === 'string' ? body.detail : JSON.stringify(body.detail)
    } catch {
      /* noop */
    }
    throw new Error(detail)
  }
  return (await res.json()) as T
}

export interface CourseSummary {
  id: number
  slug: string
  title: string
  subtitle: string | null
  description: string | null
  cover_url: string | null
  tags: string[]
  difficulty: string
  duration_hours: number
  status: string
  is_pro_only: boolean
  modules_count: number
  steps_count: number
  published_at: string | null
}

export type StepType =
  | 'video' | 'block' | 'quiz' | 'table'
  | 'python' | 'sql' | 'notebook' | 'project' | 'code_snippet'

// Note: QuizMode is used as a content.mode string; not exported to keep
// knip satisfied, but author/client code compares against the same string literals.

export interface QuizOptionVerdict {
  id: string
  state: 'correct-selected' | 'wrong-selected'
    | 'correct-missed' | 'wrong-unselected'
  explanation: string | null
}

export interface QuizCheckResult {
  passed: boolean
  score: number
  options: QuizOptionVerdict[]
  banner: string | null
  xp_gain: number
  certificate_code: string | null
}

export interface SqlSchemaColumn { name: string; type: string }
export interface SqlSchemaTable { name: string; columns: SqlSchemaColumn[] }
export interface SqlSchemaNamespace { name: string; tables: SqlSchemaTable[] }

export interface StepProgress {
  state: 'not_started' | 'in_progress' | 'completed' | 'failed'
  score: number | null
  attempts: number
  completed_at: string | null
}

export interface LearnStep {
  id: number
  slug: string
  title: string
  step_type: StepType
  content: Record<string, unknown>
  sort_order: number
  xp_reward: number
  estimated_minutes: number
  is_graded: boolean
  requires_mentor: boolean
  progress: StepProgress | null
}

export interface LearnLesson {
  id: number
  slug: string
  title: string
  summary: string | null
  sort_order: number
  steps: LearnStep[]
}

export interface LearnModule {
  id: number
  slug: string
  title: string
  description: string | null
  sort_order: number
  lessons: LearnLesson[]
}

export interface CourseTree {
  course: CourseSummary
  modules: LearnModule[]
  enrollment_id: number | null
  next_step_id: number | null
  has_access: boolean
  authenticated: boolean
}

export interface EnrollmentSummary {
  id: number
  course_id: number
  course_slug: string
  course_title: string
  status: string
  enrolled_at: string
  completed_at: string | null
  completed_steps: number
  total_steps: number
  percent_complete: number
}

export interface LearnStats {
  total_xp: number
  current_streak_days: number
  longest_streak_days: number
  last_activity_date: string | null
}

export interface LearnCertificate {
  id: number
  course_id: number
  course_title: string
  certificate_code: string
  issued_at: string
  verify_url: string
}

export interface SubmissionView {
  id: number
  step_id: number
  step_title: string
  user_id: string
  user_name: string | null
  status: string
  content: Record<string, unknown>
  artifact_s3_key: string | null
  auto_grade_result: Record<string, unknown> | null
  mentor_id: string | null
  mentor_feedback: string | null
  sla_deadline: string | null
  created_at: string
  reviewed_at: string | null
  comments?: ReviewComment[]
}

export interface ReviewComment {
  id: number
  author_id: string | null
  author_name: string | null
  file_path: string | null
  line_number: number | null
  cell_index: number | null
  body: string
  created_at: string
}

interface ProgressResult {
  state: string
  score: number | null
  attempts: number
  xp_gain: number
  certificate_code: string | null
  auto_grade?: unknown
}

export interface LearnNote {
  id: number
  course_id: number
  step_id: number
  step_title: string | null
  text: string
  context: string | null
  created_at: string
}

export const learnApi = {
  catalog: (): Promise<CourseSummary[]> => _req('/api/learn/catalog'),

  courseDetail: (slug: string): Promise<CourseTree> =>
    _req(`/api/learn/courses/${slug}`, { headers: getAuthHeaders() }),

  enroll: (slug: string): Promise<{ enrollment_id: number; course_id: number }> =>
    _req(`/api/learn/courses/${slug}/enroll`, { method: 'POST', headers: jsonHeaders() }),

  myEnrollments: (): Promise<EnrollmentSummary[]> =>
    _req('/api/learn/my/enrollments', { headers: getAuthHeaders() }),

  myStats: (): Promise<LearnStats> =>
    _req('/api/learn/my/stats', { headers: getAuthHeaders() }),

  myCertificates: (): Promise<LearnCertificate[]> =>
    _req('/api/learn/my/certificates', { headers: getAuthHeaders() }),

  saveProgress: (
    stepId: number,
    payload: { state: string; score?: number; data?: Record<string, unknown> },
  ): Promise<ProgressResult> =>
    _req(`/api/learn/steps/${stepId}/progress`, {
      method: 'POST', headers: jsonHeaders(), body: JSON.stringify(payload),
    }),

  submitQuiz: (
    stepId: number, answers: Record<string, unknown>,
  ): Promise<ProgressResult> =>
    _req(`/api/learn/steps/${stepId}/submit/quiz`, {
      method: 'POST', headers: jsonHeaders(),
      body: JSON.stringify({ step_id: stepId, answers }),
    }),

  submitCode: (
    stepId: number, code: string, passed: boolean,
    testResults: Record<string, unknown>,
  ): Promise<ProgressResult> =>
    _req(`/api/learn/steps/${stepId}/submit/code`, {
      method: 'POST', headers: jsonHeaders(),
      body: JSON.stringify({
        step_id: stepId, code, passed, test_results: testResults,
      }),
    }),

  submitProject: (
    stepId: number, notes: string | null, artifactS3Key: string | null,
  ): Promise<{ submission_id: number; status: string }> =>
    _req(`/api/learn/steps/${stepId}/submit/project`, {
      method: 'POST', headers: jsonHeaders(),
      body: JSON.stringify({
        step_id: stepId, notes, artifact_s3_key: artifactS3Key,
      }),
    }),

  stepSubmissions: (stepId: number): Promise<SubmissionView[]> =>
    _req(`/api/learn/steps/${stepId}/submissions`, { headers: getAuthHeaders() }),

  mentorQueue: (): Promise<SubmissionView[]> =>
    _req('/api/learn/mentor/queue', { headers: getAuthHeaders() }),

  mentorSubmission: (id: number): Promise<SubmissionView> =>
    _req(`/api/learn/mentor/submissions/${id}`, { headers: getAuthHeaders() }),

  mentorDecide: (
    id: number, status: 'approved' | 'rejected', feedback: string | null,
  ): Promise<SubmissionView> =>
    _req(`/api/learn/mentor/submissions/${id}/decide`, {
      method: 'POST', headers: jsonHeaders(),
      body: JSON.stringify({ status, feedback }),
    }),

  mentorAddComment: (
    id: number, body: string, filePath: string | null, lineNumber: number | null,
    cellIndex: number | null = null,
  ): Promise<ReviewComment> =>
    _req(`/api/learn/mentor/submissions/${id}/comments`, {
      method: 'POST', headers: jsonHeaders(),
      body: JSON.stringify({
        body, file_path: filePath, line_number: lineNumber,
        cell_index: cellIndex,
      }),
    }),

  authorCourses: (): Promise<Array<Record<string, unknown>>> =>
    _req('/api/learn/author/courses', { headers: getAuthHeaders() }),

  deleteCourse: (id: number): Promise<{ deleted: number }> =>
    _req(`/api/learn/author/courses/${id}`, {
      method: 'DELETE', headers: getAuthHeaders(),
    }),

  createCourse: (payload: Record<string, unknown>): Promise<Record<string, unknown>> =>
    _req('/api/learn/author/courses', {
      method: 'POST', headers: jsonHeaders(), body: JSON.stringify(payload),
    }),

  authorCourseTree: (slug: string): Promise<CourseTree> =>
    _req(`/api/learn/author/courses/${slug}/tree`, { headers: getAuthHeaders() }),

  patchCourse: (
    id: number, payload: Record<string, unknown>,
  ): Promise<Record<string, unknown>> =>
    _req(`/api/learn/author/courses/${id}`, {
      method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify(payload),
    }),

  addModule: (
    courseId: number, payload: Record<string, unknown>,
  ): Promise<Record<string, unknown>> =>
    _req(`/api/learn/author/courses/${courseId}/modules`, {
      method: 'POST', headers: jsonHeaders(), body: JSON.stringify(payload),
    }),

  patchModule: (
    moduleId: number, payload: Record<string, unknown>,
  ): Promise<Record<string, unknown>> =>
    _req(`/api/learn/author/modules/${moduleId}`, {
      method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify(payload),
    }),

  patchLesson: (
    lessonId: number, payload: Record<string, unknown>,
  ): Promise<Record<string, unknown>> =>
    _req(`/api/learn/author/lessons/${lessonId}`, {
      method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify(payload),
    }),

  addLesson: (
    moduleId: number, payload: Record<string, unknown>,
  ): Promise<Record<string, unknown>> =>
    _req(`/api/learn/author/modules/${moduleId}/lessons`, {
      method: 'POST', headers: jsonHeaders(), body: JSON.stringify(payload),
    }),

  addStep: (
    lessonId: number, payload: Record<string, unknown>,
  ): Promise<Record<string, unknown>> =>
    _req(`/api/learn/author/lessons/${lessonId}/steps`, {
      method: 'POST', headers: jsonHeaders(), body: JSON.stringify(payload),
    }),

  patchStep: (
    stepId: number, payload: Record<string, unknown>,
  ): Promise<Record<string, unknown>> =>
    _req(`/api/learn/author/steps/${stepId}`, {
      method: 'PATCH', headers: jsonHeaders(), body: JSON.stringify(payload),
    }),

  deleteLesson: (id: number): Promise<{ deleted: number }> =>
    _req(`/api/learn/author/lessons/${id}`, {
      method: 'DELETE', headers: getAuthHeaders(),
    }),

  deleteModule: (id: number): Promise<{ deleted: number }> =>
    _req(`/api/learn/author/modules/${id}`, {
      method: 'DELETE', headers: getAuthHeaders(),
    }),

  deleteStep: (stepId: number): Promise<{ deleted: number }> =>
    _req(`/api/learn/author/steps/${stepId}`, {
      method: 'DELETE', headers: getAuthHeaders(),
    }),

  adminSeedPilot: (): Promise<Record<string, unknown>> =>
    _req('/api/learn/admin/seed/pilot', {
      method: 'POST', headers: jsonHeaders(),
    }),

  addNote: (
    stepId: number, text: string, context: string | null,
  ): Promise<LearnNote> =>
    _req('/api/learn/notes', {
      method: 'POST', headers: jsonHeaders(),
      body: JSON.stringify({ step_id: stepId, text, context }),
    }),

  listNotes: (
    params: { course_id?: number; step_id?: number } = {},
  ): Promise<LearnNote[]> => {
    const qs = new URLSearchParams()
    if (params.course_id != null) qs.set('course_id', String(params.course_id))
    if (params.step_id != null) qs.set('step_id', String(params.step_id))
    const suffix = qs.toString() ? `?${qs.toString()}` : ''
    return _req(`/api/learn/notes${suffix}`, { headers: getAuthHeaders() })
  },

  deleteNote: (id: number): Promise<{ deleted: number }> =>
    _req(`/api/learn/notes/${id}`, {
      method: 'DELETE', headers: getAuthHeaders(),
    }),

  checkQuiz: (
    stepId: number, answers: Record<string, unknown>,
  ): Promise<QuizCheckResult> =>
    _req('/api/learn/quiz/check', {
      method: 'POST', headers: jsonHeaders(),
      body: JSON.stringify({ step_id: stepId, answers }),
    }),

  getSqlSchema: (): Promise<{ schemas: SqlSchemaNamespace[] }> =>
    _req('/api/learn/sql/schema', { headers: getAuthHeaders() }),

  runSql: (
    stepId: number, query: string,
  ): Promise<{
    columns: string[]
    rows: unknown[][]
    row_count: number
    truncated: boolean
    message?: string
  }> =>
    _req('/api/learn/sql/run', {
      method: 'POST', headers: jsonHeaders(),
      body: JSON.stringify({ step_id: stepId, query }),
    }),

  submitSql: (
    stepId: number, query: string,
  ): Promise<{
    result: {
      columns: string[]
      rows: unknown[][]
      row_count: number
      truncated: boolean
    }
    grade: { passed: boolean; reason: string | null }
    progress: { state: string; xp_gain: number; certificate_code: string | null }
  }> =>
    _req(`/api/learn/steps/${stepId}/submit/sql`, {
      method: 'POST', headers: jsonHeaders(),
      body: JSON.stringify({ step_id: stepId, query }),
    }),

  aiExplain: (
    stepId: number, fragment: string,
    context: string | null, question: string | null,
  ): Promise<{ answer: string }> =>
    _req('/api/learn/ai/explain', {
      method: 'POST', headers: jsonHeaders(),
      body: JSON.stringify({
        step_id: stepId, fragment, context, question,
      }),
    }),

  adminAnalyticsOverview: (): Promise<Record<string, number>> =>
    _req('/api/learn/admin/analytics/overview', { headers: getAuthHeaders() }),

  adminCourseFunnel: (courseId: number): Promise<Array<{
    step_id: number
    title: string
    started: number
    completed: number
  }>> =>
    _req(`/api/learn/admin/analytics/course/${courseId}/funnel`, {
      headers: getAuthHeaders(),
    }),
}
