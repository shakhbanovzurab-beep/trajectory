// API client for «Моя траектория» — profile-driven, versioned skill-graph roadmap.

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

export interface TrajectoryNode {
  id: string
  title: string
  category: string
  level: number
  xp_required: number
  prerequisites: string[]
  related_skills: string[]
  outcome: string
  importance: string
  resources: string[]
  deprecated: boolean
}

export interface TrajectoryEdge {
  from: string
  to: string
  type: string
}

export interface TrajectoryStage {
  name: string
  description: string
  node_ids: string[]
}

export interface TrajectoryProject {
  name: string
  description: string
  skills_applied: string[]
  tools_used: string[]
  result: string
}

export interface CareerOutcome {
  job_titles: string[]
  industry_paths: string[]
  final_capabilities: string
}

export interface TrajectoryGraph {
  trajectory_name: string
  target_role: string
  summary: string
  nodes: TrajectoryNode[]
  edges: TrajectoryEdge[]
  stages: TrajectoryStage[]
  projects: TrajectoryProject[]
  career_outcome: CareerOutcome
}

export interface Trajectory {
  id: number
  group_id: string
  version: number
  based_on_version: number | null
  status: 'active' | 'archived'
  change_type: 'FULL_REBUILD' | 'PATCH_UPDATE'
  target_role: string | null
  model: string
  payload: TrajectoryGraph
  xp_snapshot: Record<string, number>
  xp_total: number
  professional_level: string
  created_at: string
}

export interface TrajectoryVersion {
  id: number
  version: number
  status: 'active' | 'archived'
  change_type: 'FULL_REBUILD' | 'PATCH_UPDATE'
  target_role: string | null
  created_at: string
}

export interface GenerateTrajectoryInput {
  target_role?: string
  force_rebuild?: boolean
}

export const trajectoryApi = {
  generate: (input: GenerateTrajectoryInput) =>
    api<Trajectory>('/trajectory/generate', {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  getActive: () => api<Trajectory | null>('/trajectory/me'),
  listVersions: () => api<TrajectoryVersion[]>('/trajectory/me/versions'),
  getVersion: (version: number) =>
    api<Trajectory>(`/trajectory/me/versions/${version}`),
  markNodeDone: (nodeId: string) =>
    api<Trajectory>(`/trajectory/me/nodes/${encodeURIComponent(nodeId)}/done`, {
      method: 'POST',
    }),
}
