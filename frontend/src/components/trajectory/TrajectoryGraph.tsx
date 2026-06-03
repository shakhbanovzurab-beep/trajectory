import { useEffect, useRef, useState } from 'react'
import { forceX, forceY } from 'd3-force'
import ForceGraph2D from 'react-force-graph-2d'
import { STAGE_CENTERS, STAGE_COLORS } from './stages'
import type { GraphData, GraphNode } from './graphData'

interface Props {
  data: GraphData
  theme: string
  onNodeClick: (id: string) => void
}

function nodeColor(node: GraphNode): string {
  if (node.deprecated) return '#9ca3af'
  return STAGE_COLORS[node.stage]
}

export default function TrajectoryGraph({ data, theme, onNodeClick }: Props) {
  const fgRef = useRef<any>(undefined)
  const containerRef = useRef<HTMLDivElement>(null)
  const [width, setWidth] = useState(800)

  useEffect(() => {
    const update = () => {
      if (containerRef.current) setWidth(containerRef.current.getBoundingClientRect().width)
    }
    // react-doctor-disable-next-line react-doctor/no-initialize-state -- DOM measurement, not statically initialisable
    update()
    window.addEventListener('resize', update)
    return () => window.removeEventListener('resize', update)
  }, [])

  useEffect(() => {
    const fg = fgRef.current
    if (!fg) return
    fg.d3Force('x', forceX((n: GraphNode) => STAGE_CENTERS[n.stage].x).strength(0.35))
    fg.d3Force('y', forceY(0).strength(0.04))
    fg.d3ReheatSimulation()
  }, [data])

  return (
    <div ref={containerRef} className="h-[640px] w-full">
      <ForceGraph2D
        ref={fgRef}
        width={width}
        height={640}
        graphData={data}
        nodeId="id"
        nodeLabel={(n: any) => `${n.title} · ур.${n.level} · ${n.xp_required} XP`}
        nodeColor={(n: any) => nodeColor(n)}
        nodeVal={(n: any) => Math.max(2, n.level * 2)}
        nodeRelSize={5}
        linkColor={() => (theme === 'dark' ? 'rgba(255,255,255,0.18)' : 'rgba(0,0,0,0.15)')}
        linkDirectionalArrowLength={4}
        linkDirectionalArrowRelPos={1}
        linkWidth={1.2}
        cooldownTicks={200}
        d3AlphaDecay={0.02}
        d3VelocityDecay={0.3}
        onEngineStop={() => fgRef.current?.zoomToFit(400, 40)}
        onNodeClick={(n: any) => onNodeClick(n.id)}
        nodeCanvasObjectMode={() => 'after'}
        nodeCanvasObject={(node: any, ctx, scale) => {
          const fontSize = 11 / scale
          ctx.font = `${node.done ? 'bold ' : ''}${fontSize}px Inter`
          ctx.textAlign = 'center'
          ctx.textBaseline = 'top'
          ctx.fillStyle = theme === 'dark' ? '#e2e8f0' : '#1e293b'
          ctx.fillText((node.done ? '✓ ' : '') + node.title, node.x, node.y + 6 / scale)
        }}
      />
    </div>
  )
}
