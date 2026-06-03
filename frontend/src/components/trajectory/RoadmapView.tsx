import { CheckCircle2 } from 'lucide-react'
import { cn } from '@/src/lib/utils'
import { anySlugLabel } from '@/src/lib/internshipsLabels'
import type { TrajectoryGraph, TrajectoryNode } from '@/src/lib/trajectoryApi'

interface Section {
  name: string
  nodes: TrajectoryNode[]
}

function buildSections(graph: TrajectoryGraph): Section[] {
  const byId = new Map(graph.nodes.map((n) => [n.id, n]))
  const used = new Set<string>()
  const sections: Section[] = []
  for (const st of graph.stages) {
    const nodes = st.node_ids
      .map((id) => byId.get(id))
      .filter((n): n is TrajectoryNode => !!n)
    nodes.forEach((n) => used.add(n.id))
    if (nodes.length) sections.push({ name: st.name, nodes })
  }
  const rest = graph.nodes.filter((n) => !used.has(n.id))
  if (rest.length) sections.push({ name: 'Дополнительно', nodes: rest })
  return sections.length ? sections : [{ name: '', nodes: graph.nodes }]
}

function pretty(slug: string): string {
  const known = anySlugLabel(slug)
  if (known) return known
  const text = slug.replace(/_/g, ' ').trim()
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function MilestoneCard({ node, done, onSelect }: { node: TrajectoryNode; done: boolean; onSelect: (id: string) => void }) {
  const related = node.related_skills.slice(0, 6)
  return (
    <button
      type="button"
      onClick={() => onSelect(node.id)}
      className={cn(
        'w-full max-w-[320px] rounded-xl border-2 border-black/85 px-4 py-3 text-left transition-transform hover:-translate-y-0.5',
        'shadow-[3px_3px_0_0_rgba(0,0,0,0.85)]',
        done ? 'bg-emerald-300' : node.deprecated ? 'bg-gray-300' : 'bg-yellow-300',
      )}
    >
      <span className="flex items-center gap-1.5 font-bold text-black">
        {done && <CheckCircle2 className="size-4 shrink-0" />}
        {node.title}
      </span>
      <span className="mt-0.5 block text-[11px] font-semibold text-black/55">
        {node.xp_required} XP · уровень {node.level}
      </span>
      {related.length > 0 && (
        <span className="mt-2 flex flex-wrap gap-1">
          {related.map((s) => (
            <span key={s} className="rounded-md bg-black/10 px-1.5 py-0.5 text-[10px] font-medium text-black/75">
              {pretty(s)}
            </span>
          ))}
        </span>
      )}
    </button>
  )
}

const CONNECTOR = 'h-0 w-6 shrink-0 border-t-2 border-dashed border-blue-400'

function MilestoneRow({
  node, side, done, onSelect,
}: { node: TrajectoryNode; side: 'left' | 'right'; done: boolean; onSelect: (id: string) => void }) {
  return (
    <div className="relative grid grid-cols-2 items-center">
      {/* junction dot on the spine */}
      <span className="absolute left-1/2 top-1/2 z-10 size-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-blue-500 bg-background" />
      <div className="flex items-center justify-end">
        {side === 'left' && (
          <>
            <MilestoneCard node={node} done={done} onSelect={onSelect} />
            <span className={CONNECTOR} />
          </>
        )}
      </div>
      <div className="flex items-center justify-start">
        {side === 'right' && (
          <>
            <span className={CONNECTOR} />
            <MilestoneCard node={node} done={done} onSelect={onSelect} />
          </>
        )}
      </div>
    </div>
  )
}

interface Props {
  graph: TrajectoryGraph
  xpSnapshot: Record<string, number>
  onSelect: (id: string) => void
}

export default function RoadmapView({ graph, xpSnapshot, onSelect }: Props) {
  const sections = buildSections(graph)
  let index = -1
  return (
    <div className="relative mx-auto max-w-4xl px-2 py-6">
      {/* winding central spine */}
      <div className="absolute left-1/2 top-28 bottom-6 -translate-x-1/2 border-l-2 border-dashed border-blue-400/70" />

      {graph.trajectory_name && (
        <h2 className="relative z-10 mb-2 text-center text-3xl font-extrabold tracking-tight">
          {graph.trajectory_name}
        </h2>
      )}
      {graph.target_role && (
        <p className="relative z-10 mb-4 text-center text-sm text-muted-foreground">
          Цель: {pretty(graph.target_role)}
        </p>
      )}

      {sections.map((section) => (
        <section key={section.name || 'root'} className="relative mt-8">
          {section.name && (
            <div className="relative z-10 mb-6 text-center">
              <span className="inline-block bg-background px-4 text-xl font-bold text-muted-foreground">
                {section.name}
              </span>
            </div>
          )}
          <div className="space-y-6">
            {section.nodes.map((node) => {
              index += 1
              return (
                <MilestoneRow
                  key={node.id}
                  node={node}
                  side={index % 2 === 0 ? 'right' : 'left'}
                  done={(xpSnapshot[node.id] ?? 0) > 0}
                  onSelect={onSelect}
                />
              )
            })}
          </div>
        </section>
      ))}
    </div>
  )
}
