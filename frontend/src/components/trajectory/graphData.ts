// Transforms a TrajectoryGraph payload into react-force-graph nodes/links.

import type { TrajectoryGraph } from '@/src/lib/trajectoryApi'
import { stageKeyFromName, type StageKey } from './stages'

export interface GraphNode {
  id: string
  title: string
  stage: StageKey
  level: number
  xp_required: number
  done: boolean
  deprecated: boolean
}

export interface GraphLink {
  source: string
  target: string
}

export interface GraphData {
  nodes: GraphNode[]
  links: GraphLink[]
}

function stageByNode(graph: TrajectoryGraph): Record<string, StageKey> {
  const map: Record<string, StageKey> = {}
  for (const stage of graph.stages) {
    const key = stageKeyFromName(stage.name)
    for (const id of stage.node_ids) map[id] = key
  }
  return map
}

export function buildGraphData(
  graph: TrajectoryGraph,
  xpSnapshot: Record<string, number>,
): GraphData {
  const stages = stageByNode(graph)
  const ids = new Set(graph.nodes.map((n) => n.id))
  const nodes: GraphNode[] = graph.nodes.map((n) => ({
    id: n.id,
    title: n.title,
    stage: stages[n.id] ?? 'base',
    level: n.level,
    xp_required: n.xp_required,
    done: (xpSnapshot[n.id] ?? 0) > 0,
    deprecated: n.deprecated,
  }))
  const links: GraphLink[] = []
  for (const e of graph.edges) {
    if (ids.has(e.from) && ids.has(e.to)) links.push({ source: e.from, target: e.to })
  }
  return { nodes, links }
}
