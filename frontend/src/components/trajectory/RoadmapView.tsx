import { CheckCircle2 } from 'lucide-react'
import { cn } from '@/src/lib/utils'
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

function DottedConnector() {
  return <span className="hidden h-0 w-7 shrink-0 border-t-[3px] border-dotted border-blue-500 md:block" />
}

function RelatedCard({ label, side }: { label: string; side: 'left' | 'right' }) {
  const card = (
    <span className="rounded-lg border-2 border-black/80 bg-[#f8e2a0] px-4 py-2 text-sm font-medium text-black shadow-[2px_2px_0_0_rgba(0,0,0,0.8)]">
      {label}
    </span>
  )
  return (
    <div className={cn('flex items-center', side === 'left' && 'md:justify-end')}>
      {side === 'right' ? <><DottedConnector />{card}</> : <>{card}<DottedConnector /></>}
    </div>
  )
}

function Milestone({ node, done, onSelect }: { node: TrajectoryNode; done: boolean; onSelect: (id: string) => void }) {
  return (
    <button
      type="button"
      onClick={() => onSelect(node.id)}
      className={cn(
        'relative z-10 flex min-w-[160px] flex-col items-center rounded-lg border-2 border-black/85 px-5 py-3 text-center font-bold text-black transition-transform hover:-translate-y-0.5',
        'shadow-[3px_3px_0_0_rgba(0,0,0,0.85)]',
        done ? 'bg-emerald-300' : node.deprecated ? 'bg-gray-300' : 'bg-yellow-300',
      )}
    >
      <span className="flex items-center gap-1.5">
        {done && <CheckCircle2 className="size-4" />}
        {node.title}
      </span>
      <span className="text-[11px] font-semibold text-black/60">
        {node.xp_required} XP · уровень {node.level}
      </span>
    </button>
  )
}

function MilestoneRow({
  node, side, done, onSelect,
}: { node: TrajectoryNode; side: 'left' | 'right'; done: boolean; onSelect: (id: string) => void }) {
  const related = node.related_skills.slice(0, 5)
  const cards = (
    <div className="flex flex-col gap-2">
      {related.map((s) => <RelatedCard key={s} label={s} side={side} />)}
    </div>
  )
  return (
    <div className="grid grid-cols-1 items-center gap-x-8 gap-y-3 md:grid-cols-[1fr_auto_1fr]">
      <div className="order-2 md:order-1">{side === 'left' && cards}</div>
      <div className="order-1 flex justify-center md:order-2">
        <Milestone node={node} done={done} onSelect={onSelect} />
      </div>
      <div className="order-3">{side === 'right' && cards}</div>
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
    <div className="relative mx-auto max-w-5xl px-2 py-6">
      <div className="absolute left-1/2 top-28 bottom-6 hidden w-[3px] -translate-x-1/2 rounded-full bg-blue-500/80 md:block" />
      {graph.trajectory_name && (
        <h2 className="relative z-10 mb-2 text-center text-3xl font-extrabold tracking-tight">
          {graph.trajectory_name}
        </h2>
      )}
      {graph.target_role && (
        <p className="mb-4 text-center text-sm text-muted-foreground">Цель: {graph.target_role}</p>
      )}
      {sections.map((section) => (
        <section key={section.name || 'root'} className="relative mt-10">
          {section.name && (
            <h3 className="relative z-10 mb-6 text-center text-xl font-bold text-muted-foreground">
              {section.name}
            </h3>
          )}
          <div className="space-y-8">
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
