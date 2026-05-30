import { useState, useEffect, useRef, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { forceX, forceY } from 'd3-force'
import { api } from '@/src/lib/api'
import { Card, CardContent, CardHeader, CardTitle } from '@/src/components/ui/card'
import { Skeleton } from '@/src/components/ui/skeleton'
import ForceGraph2D from 'react-force-graph-2d'
import { 
  Search, 
  Filter, 
  Info, 
  Maximize2, 
  Minimize2, 
  Sparkles,
  Zap,
  Network
} from 'lucide-react'
import { Input } from '@/src/components/ui/input'
import { Button } from '@/src/components/ui/button'
import { 
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/src/components/ui/tooltip"
import { Badge } from '@/src/components/ui/badge'
import { cn } from '@/src/lib/utils'

import { 
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/src/components/ui/dialog"
import { useAppStore } from '@/src/lib/store'
import { ExternalLink, Building2, MapPin as MapPinIcon, Wallet } from 'lucide-react'

const GROUP_COLORS: Record<string, string> = {
  cad: '#3b82f6',
  bim: '#8b5cf6',
  docs: '#0ea5e9',
  estimate: '#f59e0b',
  engineering: '#ef4444',
  site: '#10b981',
  geo: '#06b6d4',
  office: '#a855f7',
  soft: '#f97316',
  other: '#6b7280',
}

const GROUP_LABELS: Record<string, string> = {
  cad: 'САПР / Проектирование',
  bim: 'BIM / Цифровые модели',
  docs: 'Проектная документация',
  estimate: 'Сметное дело',
  engineering: 'Инженерные системы',
  site: 'Стройплощадка / СМР',
  geo: 'Геодезия и изыскания',
  office: 'Офисные программы',
  soft: 'Гибкие навыки',
  other: 'Прочее',
}

const GROUP_CENTERS: Record<string, { x: number; y: number }> = {
  cad: { x: 0, y: 0 },
  bim: { x: 350, y: -200 },
  docs: { x: -350, y: -200 },
  estimate: { x: 350, y: 200 },
  engineering: { x: -350, y: 200 },
  site: { x: 0, y: 350 },
  geo: { x: 200, y: -350 },
  office: { x: -200, y: -350 },
  soft: { x: 0, y: -450 },
  other: { x: 0, y: 450 },
}

export default function SkillMindmap() {
  const { theme, language } = useAppStore()
  const ru = language === 'ru'
  const [search, setSearch] = useState('')
  const [hl, setHl] = useState({ nodes: new Set(), links: new Set(), hoverNode: null as any, selectedSkill: null as string | null })
  const [dimensions, setDimensions] = useState({ width: 800, height: 700 })
  const highlightNodes = hl.nodes
  const highlightLinks = hl.links
  const hoverNode = hl.hoverNode
  const selectedSkill = hl.selectedSkill
  const fgRef = useRef<any>()
  const containerRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const updateSize = () => {
      if (containerRef.current) {
        const rect = containerRef.current.getBoundingClientRect()
        setDimensions({ width: rect.width, height: 700 })
      }
    }
    // react-doctor-disable-next-line react-doctor/no-initialize-state -- async/derived server data or DOM measurement, not statically initialisable
    updateSize()
    window.addEventListener('resize', updateSize)
    return () => window.removeEventListener('resize', updateSize)
  }, [])

  const { data: graphData, isLoading } = useQuery({
    queryKey: ['skill-graph'],
    queryFn: api.getSkillGraph,
    staleTime: 10 * 60 * 1000,
    gcTime: 30 * 60 * 1000,
  })

  // Cluster nodes by group via proper d3 positioning forces — pulling each
  // node toward its group centre as part of the simulation, so the layout
  // settles during cooldown instead of drifting on every render frame.
  useEffect(() => {
    const fg = fgRef.current
    if (!fg || !graphData) return
    const cx = (n: any) => (GROUP_CENTERS[n.group] || GROUP_CENTERS.other).x
    const cy = (n: any) => (GROUP_CENTERS[n.group] || GROUP_CENTERS.other).y
    fg.d3Force('x', forceX(cx).strength(0.12))
    fg.d3Force('y', forceY(cy).strength(0.12))
    fg.d3ReheatSimulation()
  }, [graphData])

  const { data: skillVacancies, isLoading: isLoadingVacancies } = useQuery({
    queryKey: ['skill-vacancies', selectedSkill],
    queryFn: () => selectedSkill ? api.getVacancies({ skill: selectedSkill, limit: 20 }) : null,
    enabled: !!selectedSkill,
    staleTime: 5 * 60 * 1000,
  })

  const filteredData = useMemo(() => {
    if (!graphData) return { nodes: [], links: [] }
    if (!search) return graphData

    const s = search.toLowerCase()
    const nodes = graphData.nodes.filter(n => n.id.toLowerCase().includes(s))
    const nodeIds = new Set(nodes.map(n => n.id))
    const links = graphData.links.filter(l => nodeIds.has(l.source as string) || nodeIds.has(l.target as string))
    
    return { nodes, links }
  }, [graphData, search])

  const topSkills = useMemo(() => {
    if (!graphData) return []
    return graphData.nodes
      .toSorted((a, b) => {
        const valA = (a as any).val?.count ?? ((a as any).val || 0)
        const valB = (b as any).val?.count ?? ((b as any).val || 0)
        return valB - valA
      })
      .slice(0, 10)
  }, [graphData])

  const mostConnected = useMemo(() => {
    if (!graphData) return []
    const counts: Record<string, number> = {}
    graphData.links.forEach(l => {
      const src = typeof l.source === 'object' ? (l.source as any).id : l.source
      const tgt = typeof l.target === 'object' ? (l.target as any).id : l.target
      counts[src] = (counts[src] || 0) + 1
      counts[tgt] = (counts[tgt] || 0) + 1
    })
    return Object.entries(counts)
      .map(([id, count]) => ({ id, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 10)
  }, [graphData])

  const updateHighlight = () => {
    setHl(s => ({ ...s, nodes: new Set(highlightNodes), links: new Set(highlightLinks) }))
  }

  const handleNodeHover = (node: any) => {
    highlightNodes.clear()
    highlightLinks.clear()
    if (node) {
      highlightNodes.add(node)
      graphData?.links.forEach(link => {
        if (link.source === node.id || link.target === node.id) {
          highlightLinks.add(link)
          highlightNodes.add(link.source)
          highlightNodes.add(link.target)
        }
      })
    }
    setHl(s => ({ ...s, hoverNode: node || null, nodes: new Set(highlightNodes), links: new Set(highlightLinks) }))
  }

  const handleLinkHover = (link: any) => {
    highlightNodes.clear()
    highlightLinks.clear()
    if (link) {
      highlightLinks.add(link)
      highlightNodes.add(link.source)
      highlightNodes.add(link.target)
    }
    updateHighlight()
  }

  if (isLoading) {
    return (
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <Skeleton className="h-10 w-64" />
          <Skeleton className="h-10 w-32" />
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
          <Skeleton className="lg:col-span-3 h-[700px] rounded-xl" />
          <div className="space-y-6">
            <Skeleton className="h-64 rounded-xl" />
            <Skeleton className="h-64 rounded-xl" />
          </div>
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight flex items-center gap-2">
            <Network className="size-8 text-primary" />
            {ru ? 'Карта навыков Data Science' : 'Data Science Skill Map'}
          </h1>
          <p className="text-muted-foreground">
            {ru ? 'Визуализация связей между технологиями на рынке труда' : 'Visualization of technology connections in the job market'}
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-4 gap-6">
        <Card className={cn(
          "lg:col-span-3 overflow-hidden relative border",
          theme === 'dark' ? "bg-slate-950 border-slate-800" : "bg-white border-slate-200"
        )}>
          <div className="absolute top-4 left-4 z-10 flex items-center gap-2">
            <div className="relative">
              <Search className={cn("absolute left-2.5 top-2.5 size-4", theme === 'dark' ? "text-slate-400" : "text-slate-500")} />
              <Input
                placeholder={ru ? 'Поиск навыка...' : 'Search skill...'}
                className={cn(
                  "pl-9 w-64 focus-visible:ring-primary",
                  theme === 'dark' ? "bg-slate-900/50 border-slate-700 text-slate-200" : "bg-white border-slate-200 text-slate-900"
                )}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </div>
            <TooltipProvider>
              <Tooltip>
                <TooltipTrigger asChild>
                  <Button variant="outline" size="icon" className={cn(
                    theme === 'dark' ? "bg-slate-900/50 border-slate-700 text-slate-400" : "bg-white border-slate-200 text-slate-500"
                  )}>
                    <Info className="size-4" />
                  </Button>
                </TooltipTrigger>
                <TooltipContent>
                  <p>Узлы: навыки, линии: совместное упоминание в вакансиях.</p>
                  <p>Толщина линии зависит от частоты совпадений.</p>
                </TooltipContent>
              </Tooltip>
            </TooltipProvider>
          </div>

          <div className="absolute bottom-4 right-4 z-10 flex flex-col gap-2">
            <Button 
              variant="outline" 
              size="icon" 
              className={cn(
                theme === 'dark' ? "bg-slate-900/50 border-slate-700 text-slate-400" : "bg-white border-slate-200 text-slate-500"
              )}
              onClick={() => fgRef.current?.zoomToFit(400)}
            >
              <Maximize2 className="size-4" />
            </Button>
          </div>

          <div ref={containerRef} className="h-[700px] w-full">
            <ForceGraph2D
              ref={fgRef}
              width={dimensions.width}
              height={dimensions.height}
              graphData={filteredData}
              nodeLabel={node => `${node.id} (${(node as any).val?.count ?? (node as any).val ?? 0} вакансий)`}
              nodeColor={node => highlightNodes.has(node) ? (theme === 'dark' ? '#fff' : '#000') : (GROUP_COLORS[(node as any).group] || GROUP_COLORS.other)}
              nodeRelSize={6}
              nodeVal={node => Math.sqrt((node as any).val?.count ?? (node as any).val ?? 1) * 2}
              linkWidth={link => highlightLinks.has(link) ? 4 : Math.sqrt(link.weight) / 1.5}
              linkColor={link => highlightLinks.has(link) ? '#3b82f6' : (theme === 'dark' ? 'rgba(255,255,255,0.15)' : 'rgba(0,0,0,0.1)')}
              linkDirectionalParticles={link => highlightLinks.has(link) ? 4 : 0}
              linkDirectionalParticleWidth={2}
              onNodeHover={handleNodeHover}
              onLinkHover={handleLinkHover}
              onNodeClick={(node) => setHl(s => ({ ...s, selectedSkill: node.id }))}
              cooldownTicks={200}
              d3AlphaDecay={0.02}
              d3VelocityDecay={0.3}
              onEngineStop={() => fgRef.current?.zoomToFit(400)}
              onRenderFramePost={(ctx, globalScale) => {
                const groups = new Map<string, { x: number; y: number; count: number }>()
                filteredData.nodes.forEach((node: any) => {
                  const g = node.group || 'other'
                  if (!groups.has(g)) groups.set(g, { x: 0, y: 0, count: 0 })
                  const entry = groups.get(g)!
                  if (node.x != null && node.y != null) {
                    entry.x += node.x
                    entry.y += node.y
                    entry.count++
                  }
                })
                groups.forEach((val, group) => {
                  if (val.count === 0) return
                  const cx = val.x / val.count
                  const cy = val.y / val.count
                  const label = GROUP_LABELS[group] || group
                  const color = GROUP_COLORS[group] || GROUP_COLORS.other

                  const fontSize = 14 / globalScale
                  ctx.font = `bold ${fontSize}px Inter`
                  ctx.textAlign = 'center'
                  ctx.textBaseline = 'middle'
                  ctx.fillStyle = color + '40'
                  ctx.fillText(label, cx, cy - 20 / globalScale)
                })
              }}
              nodeCanvasObjectMode={() => 'replace'}
              nodeCanvasObject={(node: any, ctx, globalScale) => {
                const group = node.group || 'other'

                const label = node.id;
                const fontSize = 12/globalScale;
                ctx.font = `${fontSize}px Inter`;
                const textWidth = ctx.measureText(label).width;
                const bckgDimensions = [textWidth, fontSize].map(n => n + fontSize * 0.2);

                ctx.fillStyle = theme === 'dark' ? 'rgba(15, 23, 42, 0.8)' : 'rgba(255, 255, 255, 0.8)';
                ctx.fillRect(node.x - bckgDimensions[0] / 2, node.y - bckgDimensions[1] / 2, bckgDimensions[0], bckgDimensions[1]);

                ctx.textAlign = 'center';
                ctx.textBaseline = 'middle';
                const color = highlightNodes.has(node) ? (theme === 'dark' ? '#fff' : '#000') : (GROUP_COLORS[group] || GROUP_COLORS.other)
                ctx.fillStyle = color;
                ctx.fillText(label, node.x as number, node.y as number);

                node.__bckgDimensions = bckgDimensions;
              }}
              nodePointerAreaPaint={(node: any, color, ctx) => {
                ctx.fillStyle = color;
                const bckgDimensions = node.__bckgDimensions;
                bckgDimensions && ctx.fillRect(node.x - bckgDimensions[0] / 2, node.y - bckgDimensions[1] / 2, bckgDimensions[0], bckgDimensions[1]);
              }}
            />
          </div>

          {hoverNode && (
            <div className={cn(
              "absolute bottom-4 left-4 z-10 p-4 border rounded-lg backdrop-blur-sm max-w-xs animate-in fade-in slide-in-from-bottom-2",
              theme === 'dark' ? "bg-slate-900/90 border-slate-700" : "bg-white/90 border-slate-200"
            )}>
              <div className="flex items-center gap-2 mb-2">
                <div className="size-3 rounded-full" style={{ backgroundColor: GROUP_COLORS[hoverNode.group] || GROUP_COLORS.other }} />
                <h4 className={cn("font-bold", theme === 'dark' ? "text-slate-100" : "text-slate-900")}>{hoverNode.id}</h4>
              </div>
              <div className="space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Вакансий:</span>
                  <span className={cn("font-mono", theme === 'dark' ? "text-slate-200" : "text-slate-900")}>{hoverNode.val?.count ?? hoverNode.val ?? 0}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-muted-foreground">Группа:</span>
                  <Badge variant="outline" className={cn("text-[10px] uppercase", theme === 'dark' ? "border-slate-700 text-slate-300" : "border-slate-200 text-slate-700")}>
                    {hoverNode.group}
                  </Badge>
                </div>
                <div className={cn("pt-2 border-t", theme === 'dark' ? "border-slate-800" : "border-slate-100")}>
                  <p className="text-[10px] uppercase font-bold text-muted-foreground mb-1 tracking-wider">Связанные навыки</p>
                  <div className="flex flex-wrap gap-1">
                    {graphData?.links
                      .filter(l => {
                        const src = typeof l.source === 'object' ? (l.source as any).id : l.source
                        const tgt = typeof l.target === 'object' ? (l.target as any).id : l.target
                        return src === hoverNode.id || tgt === hoverNode.id
                      })
                      .sort((a, b) => b.weight - a.weight)
                      .slice(0, 5)
                      .map(l => {
                        const src = typeof l.source === 'object' ? (l.source as any).id : l.source
                        const tgt = typeof l.target === 'object' ? (l.target as any).id : l.target
                        const other = src === hoverNode.id ? tgt : src;
                        return (
                          <Badge key={other} variant="secondary" className={cn("border-none text-[10px]", theme === 'dark' ? "bg-slate-800 text-slate-300" : "bg-slate-100 text-slate-700")}>
                            {other}
                          </Badge>
                        );
                      })}
                  </div>
                </div>
                <div className="pt-2">
                  <p className="text-[10px] text-primary font-medium animate-pulse">Нажмите, чтобы увидеть вакансии</p>
                </div>
              </div>
            </div>
          )}
        </Card>

        <div className="space-y-6">
          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Zap className="size-4 text-amber-500" />
                Топ востребованных
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {topSkills.map((skill, i) => (
                <div key={skill.id} className="flex items-center justify-between gap-2 group">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className="text-xs font-mono text-muted-foreground w-4 shrink-0">{i + 1}</span>
                    <button type="button" title={skill.id} className="text-sm font-medium group-hover:text-primary transition-colors cursor-pointer bg-transparent border-none p-0 truncate text-left min-w-0" onClick={() => setHl(s => ({ ...s, selectedSkill: skill.id }))}>
                      {skill.id}
                    </button>
                  </div>
                  <span className="text-xs font-bold bg-muted px-2 py-0.5 rounded shrink-0">{skill.val?.count ?? skill.val}</span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Sparkles className="size-4 text-purple-500" />
                Центральные навыки
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              {mostConnected.map((skill, i) => (
                <div key={skill.id} className="flex items-center justify-between gap-2 group">
                  <div className="flex items-center gap-2 min-w-0 flex-1">
                    <span className="text-xs font-mono text-muted-foreground w-4 shrink-0">{i + 1}</span>
                    <button type="button" title={skill.id} className="text-sm font-medium group-hover:text-primary transition-colors cursor-pointer bg-transparent border-none p-0 truncate text-left min-w-0" onClick={() => setHl(s => ({ ...s, selectedSkill: skill.id }))}>
                      {skill.id}
                    </button>
                  </div>
                  <span className="text-xs text-muted-foreground shrink-0">{skill.count} связей</span>
                </div>
              ))}
            </CardContent>
          </Card>

          <Card>
            <CardHeader className="pb-2">
              <CardTitle className="text-sm font-bold flex items-center gap-2">
                <Network className="size-4 text-primary" />
                Кластеры навыков
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-2">
              {Object.entries(GROUP_LABELS).map(([key, label]) => (
                <div key={key} className="flex items-center gap-2">
                  <div className="size-3 rounded-full shrink-0" style={{ backgroundColor: GROUP_COLORS[key] }} />
                  <span className="text-xs">{label}</span>
                </div>
              ))}
            </CardContent>
          </Card>
        </div>
      </div>

      <Dialog open={!!selectedSkill} onOpenChange={(open) => !open && setHl(s => ({ ...s, selectedSkill: null }))}>
        <DialogContent className="max-w-3xl max-h-[80vh] flex flex-col p-0">
          <DialogHeader className="p-6 pb-2">
            <DialogTitle className="text-2xl flex items-center gap-2">
              Вакансии с навыком <span className="text-primary">{selectedSkill}</span>
            </DialogTitle>
            <DialogDescription>
              Топ востребованных позиций на рынке труда для выбранного навыка
            </DialogDescription>
          </DialogHeader>
          
          <div className="flex-1 min-h-0 overflow-y-auto p-6 pt-2">
            {isLoadingVacancies ? (
              <div className="space-y-4">
                {['s1', 's2', 's3'].map(k => (
                  <Skeleton key={k} className="h-32 w-full rounded-xl" />
                ))}
              </div>
            ) : skillVacancies?.data.length ? (
              <div className="grid gap-4">
                {skillVacancies.data.map((vacancy) => (
                  <Card key={vacancy.id} className="hover:border-primary/50 transition-colors">
                    <CardContent className="p-4">
                      <div className="flex justify-between items-start gap-4">
                        <div className="space-y-1">
                          <h4 className="font-bold text-lg leading-tight">{vacancy.title}</h4>
                          <div className="flex items-center gap-3 text-sm text-muted-foreground">
                            <span className="flex items-center gap-1">
                              <Building2 className="size-3.5" />
                              {vacancy.company}
                            </span>
                            <span className="flex items-center gap-1">
                              <MapPinIcon className="size-3.5" />
                              {vacancy.area}
                            </span>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="flex items-center gap-1 text-primary font-bold">
                            <Wallet className="size-4" />
                            {vacancy.salary_from ? (
                              <span>
                                {vacancy.salary_from.toLocaleString()} {vacancy.salary_to ? `- ${vacancy.salary_to.toLocaleString()}` : ''} ₽
                              </span>
                            ) : (
                              <span>З/П не указана</span>
                            )}
                          </div>
                          <Button variant="link" size="sm" className="h-auto p-0 text-xs" asChild>
                            <a href={vacancy.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-1">
                              Смотреть на HH.ru
                              <ExternalLink className="size-3" />
                            </a>
                          </Button>
                        </div>
                      </div>
                      <div className="mt-3 flex flex-wrap gap-1">
                        {vacancy.key_skills.slice(0, 6).map(skill => (
                          <Badge key={skill} variant="secondary" className="text-[10px] py-0 h-5">
                            {skill}
                          </Badge>
                        ))}
                      </div>
                    </CardContent>
                  </Card>
                ))}
              </div>
            ) : (
              <div className="text-center py-12 text-muted-foreground">
                Вакансий с данным навыком не найдено
              </div>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </div>
  )
}
