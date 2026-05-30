import { useState, useEffect, useRef, useCallback, useMemo, useSyncExternalStore } from 'react'
import { createPortal } from 'react-dom'
import WhiteboardPanel from '@/src/components/meeting/WhiteboardPanel'
import type { WhiteboardPanelHandle, WbMessage } from '@/src/components/meeting/WhiteboardPanel'
import { useParams, useNavigate } from 'react-router-dom'
import { useAppStore } from '@/src/lib/store'
import { api } from '@/src/lib/api'
import { cn } from '@/src/lib/utils'
import {
  Room, RoomEvent, Track, RemoteParticipant,
  ExternalE2EEKeyProvider, VideoPresets, ConnectionQuality, LocalVideoTrack,
} from 'livekit-client'
import type { RoomOptions, VideoCodec, VideoEncoding } from 'livekit-client'
import {
  Mic, MicOff, Video, VideoOff, MonitorUp, MonitorOff,
  Phone, Copy, Check, Users, MessageSquare, Settings,
  ChevronDown, ShieldCheck, X, Send, Maximize, Minimize,
  Bot, Sparkles, BrainCircuit, Zap, Loader2, FileText, ListChecks, Lightbulb,
  Network, RefreshCw, Circle, Download, Smile, Link2, LayoutGrid, GalleryHorizontalEnd, Focus, PanelRight,
  Paperclip, File, Image as ImageIcon, MoreVertical, PencilRuler,
} from 'lucide-react'
import { Button } from '@/src/components/ui/button'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import rehypeHighlight from 'rehype-highlight'
import data from '@emoji-mart/data'
import Picker from '@emoji-mart/react'
// Mind map rendered as structured SVG tree (left-to-right)

/* ─── Types ─────────────────────────────────────────────── */

interface Peer {
  id: string
  name: string
  avatar: string | null
  stream: MediaStream | null
  hasVideo?: boolean
  isScreenShare?: boolean
}

interface TranscriptEntry {
  id: string
  speaker: string
  text: string
  timestamp: string
  isFinal: boolean
}

interface ChatMsg {
  id: string
  role: 'assistant' | 'user'
  content: string
  isTyping?: boolean
}

interface Insight {
  id: string
  type: 'summary' | 'task' | 'idea'
  text: string
}

interface MindMapBranch { label: string; children: string[] }
interface MindMapData { root: string; branches: MindMapBranch[] }

/* ─── Responsive hooks ─────────────────────────────────── */

function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(query)
      mq.addEventListener('change', onChange)
      return () => mq.removeEventListener('change', onChange)
    },
    () => window.matchMedia(query).matches,
    () => false,
  )
}

function useIsMobile() {
  return useMediaQuery('(max-width: 768px)')
}

function useIsTablet() {
  return useMediaQuery('(min-width: 769px) and (max-width: 1024px)')
}

function useIsLandscape() {
  return useMediaQuery('(orientation: landscape) and (max-height: 500px)')
}

/* ─── Swipe-to-dismiss hook ─────────────────────────────── */

function useSwipeToDismiss(ref: React.RefObject<HTMLDivElement | null>, onDismiss: () => void, enabled: boolean) {
  const startX = useRef(0)
  const currentX = useRef(0)
  const swiping = useRef(false)

  useEffect(() => {
    if (!enabled || !ref.current) return
    const el = ref.current

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches[0].clientX > 40) return // only from left edge
      startX.current = e.touches[0].clientX
      currentX.current = startX.current
      swiping.current = true
    }
    const onTouchMove = (e: TouchEvent) => {
      if (!swiping.current) return
      currentX.current = e.touches[0].clientX
      const dx = currentX.current - startX.current
      if (dx > 0) el.style.transform = `translateX(${dx}px)`
    }
    const onTouchEnd = () => {
      if (!swiping.current) return
      swiping.current = false
      const dx = currentX.current - startX.current
      if (dx > 120) {
        el.style.transform = `translateX(100%)`
        el.style.transition = 'transform 0.2s ease-out'
        setTimeout(onDismiss, 200)
      } else {
        el.style.transform = ''
        el.style.transition = 'transform 0.15s ease-out'
        setTimeout(() => { el.style.transition = '' }, 150)
      }
    }

    el.addEventListener('touchstart', onTouchStart, { passive: true })
    el.addEventListener('touchmove', onTouchMove, { passive: true })
    el.addEventListener('touchend', onTouchEnd, { passive: true })
    return () => {
      el.removeEventListener('touchstart', onTouchStart)
      el.removeEventListener('touchmove', onTouchMove)
      el.removeEventListener('touchend', onTouchEnd)
    }
  }, [enabled, ref, onDismiss])
}

/* ─── LiveKit E2EE ─────────────────────────────────────── */
// E2EE key = SHA-256(serverSecret + roomId). Server secret is 48 random bytes
// generated per-room and only returned to authenticated participants.
// Instant derivation (~0ms) — no PBKDF2 needed since secret has full entropy.

async function deriveE2EEKey(
  roomId: string,
  serverSecret: string | null,
): Promise<ArrayBuffer> {
  const seed = serverSecret ? `${serverSecret}:${roomId}` : `trajectory-e2ee-${roomId}`
  return crypto.subtle.digest('SHA-256', new TextEncoder().encode(seed))
}

/* ─── Audio constraints with noise suppression ──────────── */

const isIOS = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1)

const AUDIO_CONSTRAINTS: MediaTrackConstraints = {
  echoCancellation: true,
  noiseSuppression: true,
  autoGainControl: true,
  // sampleRate not supported on iOS Safari — causes getUserMedia to fail
  ...(isIOS ? {} : { sampleRate: 48000 }),
  channelCount: 1,
}

/* ─── AI API via backend proxy ─────────────────────────── */

const callAI = async (
  messages: { role: string; content: string }[],
  systemPrompt: string
): Promise<string> => {
  const res = await fetch('/api/ai/copilot', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      messages: [{ role: 'system', content: systemPrompt }, ...messages],
      temperature: 0.5,
      max_tokens: 2048,
    }),
  })
  const data = await res.json()
  if (!res.ok || data.error) throw new Error(data.error || `API ${res.status}`)
  return data.choices?.[0]?.message?.content || ''
}

/* ─── Markdown renderer for AI chat ───────────────────────── */

const markdownComponents = {
  p: ({ children }: any) => <p className="mb-2 last:mb-0">{children}</p>,
  strong: ({ children }: any) => <strong className="font-semibold text-white/90">{children}</strong>,
  em: ({ children }: any) => <em className="italic text-white/70">{children}</em>,
  h1: ({ children }: any) => <h1 className="text-sm font-bold text-white/90 mb-2 mt-3 first:mt-0">{children}</h1>,
  h2: ({ children }: any) => <h2 className="text-[13px] font-bold text-white/90 mb-1.5 mt-2.5 first:mt-0">{children}</h2>,
  h3: ({ children }: any) => <h3 className="text-xs font-bold text-white/85 mb-1 mt-2 first:mt-0">{children}</h3>,
  ul: ({ children }: any) => <ul className="list-disc list-inside mb-2 space-y-0.5 text-white/65">{children}</ul>,
  ol: ({ children }: any) => <ol className="list-decimal list-inside mb-2 space-y-0.5 text-white/65">{children}</ol>,
  li: ({ children }: any) => <li className="text-xs leading-relaxed">{children}</li>,
  code: ({ inline, className, children }: any) => {
    if (inline) return <code className="px-1 py-0.5 rounded bg-white/10 text-yellow-300 text-[10px] font-mono">{children}</code>
    return <pre className="my-2 p-2.5 rounded-lg bg-black/60 border border-white/5 overflow-x-auto"><code className={cn('text-[10px] font-mono leading-relaxed text-white/80', className)}>{children}</code></pre>
  },
  blockquote: ({ children }: any) => <blockquote className="border-l-2 border-yellow-500/40 pl-3 my-2 text-white/50 italic">{children}</blockquote>,
  table: ({ children }: any) => <div className="my-2 overflow-x-auto"><table className="w-full text-[10px] border-collapse">{children}</table></div>,
  th: ({ children }: any) => <th className="border border-white/10 px-2 py-1 bg-white/5 text-left font-semibold text-white/70">{children}</th>,
  td: ({ children }: any) => <td className="border border-white/10 px-2 py-1 text-white/60">{children}</td>,
  a: ({ href, children }: any) => <a href={href} target="_blank" rel="noopener noreferrer" className="text-yellow-400 hover:text-yellow-300 underline">{children}</a>,
  hr: () => <hr className="my-2 border-white/10" />,
}

/* ─── MindMap structured tree component ───────────────────── */

const BRANCH_COLORS = ['#60A5FA', '#F472B6', '#FB923C', '#34D399', '#A78BFA', '#FBBF24', '#F87171', '#38BDF8']

function MindMapSVG({ data, isFullscreen, svgRef }: { data: MindMapData; isFullscreen?: boolean; svgRef?: React.RefObject<SVGSVGElement | null> }) {
  const containerRef = useRef<HTMLDivElement>(null)
  const [containerW, setContainerW] = useState(600)

  useEffect(() => {
    if (!containerRef.current) return
    const obs = new ResizeObserver(entries => {
      for (const e of entries) setContainerW(e.contentRect.width)
    })
    // react-doctor-disable-next-line react-doctor/no-initialize-state
    obs.observe(containerRef.current)
    return () => obs.disconnect()
  }, [])

  const fontSize = isFullscreen ? { root: 20, branch: 15, leaf: 13 } : { root: 13, branch: 11, leaf: 10 }
  const nodeR = isFullscreen ? { root: 10, branch: 6, leaf: 4 } : { root: 7, branch: 5, leaf: 3 }

  // Estimate text width using character count * avg char width
  const estimateTextW = useCallback((text: string, fs: number, bold: boolean) => {
    const avgCharW = bold ? fs * 0.62 : fs * 0.55
    return text.length * avgCharW
  }, [])

  const layout = useMemo(() => {
    const branches = data.branches
    const padX = isFullscreen ? 80 : 30
    const padY = isFullscreen ? 60 : 35
    const leafGap = isFullscreen ? 36 : 26
    const branchSpacing = isFullscreen ? 28 : 18

    // Measure column widths to prevent overlap
    const rootTextW = estimateTextW(data.root, fontSize.root, true) + 30
    const maxBranchTextW = branches.reduce((mx, b) => Math.max(mx, estimateTextW(b.label, fontSize.branch, true)), 0) + 20
    const maxLeafTextW = branches.reduce((mx, b) => {
      const childMax = b.children.reduce((cm, c) => Math.max(cm, estimateTextW(c, fontSize.leaf, false)), 0)
      return Math.max(mx, childMax)
    }, 0) + 15

    const colGap = isFullscreen ? 60 : 36
    const minSvgW = padX + rootTextW + colGap + maxBranchTextW + colGap + maxLeafTextW + padX
    const svgW = Math.max(containerW, minSvgW, 400)

    const rootX = padX + 10
    const branchX = rootX + rootTextW + colGap
    const leafX = branchX + maxBranchTextW + colGap

    type NodeInfo = { id: string; x: number; y: number; label: string; color: string; type: 'root' | 'branch' | 'leaf' }
    type LinkInfo = { x1: number; y1: number; x2: number; y2: number; color: string }

    const nodes: NodeInfo[] = []
    const links: LinkInfo[] = []

    // Stack branch blocks vertically
    const branchBlocks: { branchY: number; childYs: number[] }[] = []
    let totalH = padY

    branches.forEach((branch) => {
      const numChildren = branch.children.length
      const blockH = numChildren > 0 ? (numChildren - 1) * leafGap + 20 : 20
      const branchY = totalH + blockH / 2
      const childYs: number[] = []
      if (numChildren > 0) {
        const startY = branchY - ((numChildren - 1) * leafGap) / 2
        for (let ci = 0; ci < numChildren; ci++) childYs.push(startY + ci * leafGap)
      }
      branchBlocks.push({ branchY, childYs })
      totalH += blockH + branchSpacing
    })

    const svgH = totalH + padY
    const rootY = svgH / 2

    nodes.push({ id: 'root', x: rootX, y: rootY, label: data.root, color: '#8B5CF6', type: 'root' })

    branches.forEach((branch, bi) => {
      const color = BRANCH_COLORS[bi % BRANCH_COLORS.length]
      const { branchY: by, childYs } = branchBlocks[bi]

      nodes.push({ id: `b-${bi}`, x: branchX, y: by, label: branch.label, color, type: 'branch' })
      links.push({ x1: rootX, y1: rootY, x2: branchX, y2: by, color: color + '50' })

      childYs.forEach((cy, ci) => {
        nodes.push({ id: `b-${bi}-c-${ci}`, x: leafX, y: cy, label: branch.children[ci], color: color + 'BB', type: 'leaf' })
        links.push({ x1: branchX, y1: by, x2: leafX, y2: cy, color: color + '30' })
      })
    })

    return { nodes, links, svgW, svgH }
  // react-doctor-disable-next-line react-doctor/exhaustive-deps
  }, [data, containerW, isFullscreen, fontSize, estimateTextW])

  return (
    <div ref={containerRef} className="size-full overflow-auto">
      <svg ref={svgRef} width={layout.svgW} height={layout.svgH} xmlns="http://www.w3.org/2000/svg" className="select-none">
        <rect width={layout.svgW} height={layout.svgH} fill="#09090b" />
        <defs>
          <filter id="glow"><feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge></filter>
        </defs>
        {layout.links.map((l) => {
          const cx1 = l.x1 + (l.x2 - l.x1) * 0.5
          return <path key={`l-${l.x1}-${l.y1}-${l.x2}-${l.y2}`} d={`M${l.x1},${l.y1} C${cx1},${l.y1} ${cx1},${l.y2} ${l.x2},${l.y2}`}
            fill="none" stroke={l.color} strokeWidth={isFullscreen ? 2.5 : 1.8} />
        })}
        {layout.nodes.map(node => {
          const r = nodeR[node.type]
          const fs = fontSize[node.type]
          const isRoot = node.type === 'root'
          const isBranch = node.type === 'branch'
          const textW = estimateTextW(node.label, fs, isRoot || isBranch)
          return (
            <g key={node.id}>
              <circle cx={node.x} cy={node.y} r={r} fill={node.color}
                filter={isRoot ? 'url(#glow)' : undefined} />
              {isRoot ? (
                <g>
                  <rect x={node.x + r + 10} y={node.y - fs * 0.75} width={textW + 20} height={fs * 1.5}
                    rx={fs * 0.5} fill="#8B5CF6" opacity={0.9} />
                  <text x={node.x + r + 20} y={node.y}
                    fontSize={fs} fontWeight="bold" fill="#fff" dominantBaseline="central" fontFamily="system-ui, sans-serif">{node.label}</text>
                </g>
              ) : (
                <text x={node.x + r + 8} y={node.y}
                  fontSize={fs} fontWeight={isBranch ? 'bold' : 'normal'}
                  fill={node.color} dominantBaseline="central" opacity={isBranch ? 1 : 0.75} fontFamily="system-ui, sans-serif">{node.label}</text>
              )}
            </g>
          )
        })}
      </svg>
    </div>
  )
}

function MindMapTab({ mapData, isLoading, isFullscreen, onToggleFullscreen, onRegenerate, transcriptEntries, ru }: {
  mapData: MindMapData | null; isLoading: boolean; isFullscreen?: boolean
  onToggleFullscreen?: () => void; onRegenerate: () => void; transcriptEntries: TranscriptEntry[]; ru?: boolean
}) {
  const finalEntries = transcriptEntries.filter(e => e.isFinal)
  const mindmapSvgRef = useRef<SVGSVGElement | null>(null)

  // ESC to exit fullscreen
  useEffect(() => {
    if (!isFullscreen) return
    const handler = (e: KeyboardEvent) => { if (e.key === 'Escape') onToggleFullscreen?.() }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  // react-doctor-disable-next-line react-doctor/prefer-use-effect-event
  }, [isFullscreen, onToggleFullscreen])

  const saveMindMapSVG = useCallback(() => {
    const svgEl = mindmapSvgRef.current
    if (!svgEl) return
    const serializer = new XMLSerializer()
    const svgString = serializer.serializeToString(svgEl)
    const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' })
    const a = document.createElement('a')
    a.href = URL.createObjectURL(blob)
    a.download = `mindmap-${new Date().toISOString().slice(0, 10)}.svg`
    a.click()
    URL.revokeObjectURL(a.href)
  }, [])

  if (finalEntries.length < 2) {
    return (<div className="flex-1 flex flex-col items-center justify-center py-16 text-center p-4">
      <Network size={20} className="text-white/15 mb-3" /><p className="text-xs text-white/30">Недостаточно данных</p>
    </div>)
  }

  const toolbar = (fs: boolean) => (
    <div className={cn('flex items-center justify-between shrink-0', fs ? 'px-6 pt-5 pb-3' : 'mb-3')}>
      <div className="flex items-center gap-1.5"><Network size={fs ? 16 : 12} className="text-yellow-400" />
        <span className={cn('font-medium text-white/50', fs ? 'text-sm' : 'text-[10px]')}>Карта встречи</span></div>
      <div className="flex items-center gap-3">
        {mapData && (
          <button type="button" onClick={saveMindMapSVG} className={cn('text-white/30 hover:text-white/60 flex items-center gap-1', fs ? 'text-xs' : 'text-[9px]')} title="Сохранить SVG">
            <Download size={fs ? 14 : 8} /> Сохранить SVG</button>
        )}
        <button type="button" onClick={onRegenerate} disabled={isLoading}
          className={cn('text-yellow-400/60 hover:text-yellow-400 uppercase tracking-widest font-bold disabled:opacity-40 flex items-center gap-1', fs ? 'text-xs' : 'text-[9px]')}>
          {isLoading ? <Loader2 size={fs ? 14 : 8} className="animate-spin" /> : <RefreshCw size={fs ? 14 : 8} />} Обновить
        </button>
        {onToggleFullscreen && (
          <button type="button" onClick={onToggleFullscreen} className={cn('text-white/30 hover:text-white/60 flex items-center gap-1', fs ? 'text-xs' : 'text-[9px]')} title={fs ? 'Свернуть' : 'На весь экран'}>
            {fs ? <Minimize size={16} /> : <Maximize size={10} />}
            {fs && ' Свернуть'}
          </button>
        )}
      </div>
    </div>
  )

  const mapContent = (fs: boolean) => (
    <div className={cn('flex-1 overflow-hidden', fs ? 'mx-4 mb-4 rounded-2xl border border-white/5 bg-black/40' : 'rounded-xl border border-white/5 bg-black/40')}>
      {isLoading && !mapData ? (
        <div className="flex flex-col items-center justify-center min-h-[200px]">
          <Loader2 size={24} className="text-yellow-400/40 animate-spin mb-3" />
          <p className="text-[9px] text-white/20 uppercase tracking-widest">Генерация...</p>
        </div>
      ) : mapData ? (
        <MindMapSVG data={mapData} isFullscreen={fs} svgRef={mindmapSvgRef} />
      ) : null}
    </div>
  )

  // Inline panel (inside copilot sidebar)
  const inlinePanel = (
    <div className="flex flex-col flex-1 p-4 overflow-hidden">
      {toolbar(false)}
      {mapContent(false)}
    </div>
  )

  // Fullscreen overlay via portal — renders outside any overflow:hidden parent
  const fullscreenPanel = isFullscreen ? createPortal(
    <div className="fixed inset-0 z-[9999] bg-zinc-950 flex flex-col" style={{ isolation: 'isolate' }}>
      {toolbar(true)}
      {mapContent(true)}
    </div>,
    document.body,
  ) : null

  return (<>{inlinePanel}{fullscreenPanel}</>)
}

/* ─── CopilotPanel ──────────────────────────────────────── */

const defaultChat: ChatMsg[] = [{ id: 'welcome', role: 'assistant', content: 'Привет! Я ассистент встречи. Задайте вопрос о ходе обсуждения.' }]

const copilotTabs = [
  { id: 'transcript' as const, label: 'Эфир', icon: MessageSquare },
  { id: 'chat' as const, label: 'Чат', icon: BrainCircuit },
  { id: 'insights' as const, label: 'Смыслы', icon: Zap },
  { id: 'mindmap' as const, label: 'Карта', icon: Network },
]

function insightMeta(type: Insight['type']) {
  switch (type) {
    case 'summary': return { icon: FileText, color: 'text-yellow-400', bg: 'bg-yellow-500/[0.08]', border: 'ring-yellow-500/15', label: 'Решение' }
    case 'task': return { icon: ListChecks, color: 'text-emerald-400', bg: 'bg-emerald-500/[0.08]', border: 'ring-emerald-500/15', label: 'Задача' }
    case 'idea': return { icon: Lightbulb, color: 'text-violet-400', bg: 'bg-violet-500/[0.08]', border: 'ring-violet-500/15', label: 'Идея' }
  }
}

function CopilotPanel({
  onClose, transcriptEntries, onSyncInsights, onSyncMindmap,
  initialChat, initialInsights, initialMindmap, onPersist, isMobile,
}: {
  onClose: () => void
  transcriptEntries: TranscriptEntry[]
  onSyncInsights?: (insights: Insight[]) => void
  onSyncMindmap?: (data: MindMapData) => void
  initialChat?: ChatMsg[]
  initialInsights?: Insight[]
  initialMindmap?: MindMapData | null
  onPersist?: (data: { copilotChat: ChatMsg[]; copilotInsights: Insight[]; copilotMindmap: MindMapData | null }) => void
  isMobile?: boolean
}) {
  const [cp, setCp] = useState({
    activeTab: 'transcript' as 'transcript' | 'chat' | 'insights' | 'mindmap',
    // react-doctor-disable-next-line react-doctor/no-event-handler
    chatMessages: (initialChat?.length ? initialChat : defaultChat) as ChatMsg[],
    chatInput: '', isChatLoading: false,
    insights: (initialInsights ?? []) as Insight[], isInsightsLoading: false,
    mapData: (initialMindmap ?? null) as MindMapData | null, isMapLoading: false,
    mindmapFullscreen: false,
  })
  // react-doctor-disable-next-line react-doctor/no-event-handler
  const { activeTab, chatMessages, chatInput, isChatLoading, insights, isInsightsLoading, mapData, isMapLoading, mindmapFullscreen } = cp
  const setActiveTab = (v: typeof cp.activeTab) => setCp(s => ({ ...s, activeTab: v }))
  const setChatMessages = (v: ChatMsg[] | ((p: ChatMsg[]) => ChatMsg[])) => setCp(s => ({ ...s, chatMessages: typeof v === 'function' ? v(s.chatMessages) : v }))
  const setChatInput = (v: string) => setCp(s => ({ ...s, chatInput: v }))
  const setIsChatLoading = (v: boolean) => setCp(s => ({ ...s, isChatLoading: v }))
  const setInsights = (v: Insight[]) => setCp(s => ({ ...s, insights: v }))
  const setIsInsightsLoading = (v: boolean) => setCp(s => ({ ...s, isInsightsLoading: v }))
  const setMapData = (v: MindMapData | null) => setCp(s => ({ ...s, mapData: v }))
  const setIsMapLoading = (v: boolean) => setCp(s => ({ ...s, isMapLoading: v }))
  const toggleMindmapFullscreen = useCallback(() => setCp(s => ({ ...s, mindmapFullscreen: !s.mindmapFullscreen })), [])
  // react-doctor-disable-next-line react-doctor/no-event-handler
  const hasAutoGenerated = useRef({ insights: (initialInsights?.length ?? 0) > 0, mindmap: !!initialMindmap })
  const typingRef = useRef<ReturnType<typeof setInterval> | null>(null)
  const transcriptScrollRef = useRef<HTMLDivElement>(null)
  const chatScrollRef = useRef<HTMLDivElement>(null)

  const finalCount = transcriptEntries.filter(e => e.isFinal).length

  // Persist copilot data on change
  const copilotSaveRef = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => {
    if (!onPersist) return
    clearTimeout(copilotSaveRef.current)
    copilotSaveRef.current = setTimeout(() => {
      onPersist({ copilotChat: chatMessages, copilotInsights: insights, copilotMindmap: mapData })
    }, 500)
    return () => clearTimeout(copilotSaveRef.current)
  }, [chatMessages, insights, mapData, onPersist])

  const saveTranscript = useCallback(() => {
    const finals = transcriptEntries.filter(e => e.isFinal)
    if (finals.length === 0) return
    const text = finals.map(e => `[${e.timestamp}] ${e.speaker}: ${e.text}`).join('\n')
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob)
    a.download = `transcript-${new Date().toISOString().slice(0, 10)}.txt`
    a.click(); URL.revokeObjectURL(a.href)
  }, [transcriptEntries])

  const saveInsights = useCallback(() => {
    if (insights.length === 0) return
    const typeLabel = { summary: 'Решение', task: 'Задача', idea: 'Идея' } as const
    const text = insights.map(i => `[${typeLabel[i.type]}] ${i.text}`).join('\n')
    const blob = new Blob([text], { type: 'text/plain;charset=utf-8' })
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob)
    a.download = `insights-${new Date().toISOString().slice(0, 10)}.txt`
    a.click(); URL.revokeObjectURL(a.href)
  }, [insights])

  useEffect(() => { if (transcriptScrollRef.current) transcriptScrollRef.current.scrollTop = transcriptScrollRef.current.scrollHeight }, [transcriptEntries.length])
  // react-doctor-disable-next-line react-doctor/exhaustive-deps
  useEffect(() => { if (chatScrollRef.current) chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight }, [chatMessages.length, chatMessages[chatMessages.length - 1]?.content])
  useEffect(() => () => { if (typingRef.current) clearInterval(typingRef.current) }, [])

  const transcriptContext = useCallback(() => {
    const f = transcriptEntries.filter(e => e.isFinal)
    return f.length === 0 ? 'Транскрипция пуста.' : f.map(e => `[${e.timestamp}] ${e.speaker}: ${e.text}`).join('\n')
  }, [transcriptEntries])

  const typeMessage = useCallback((fullText: string, messageId: string) => {
    let i = 0
    setChatMessages(prev => [...prev, { id: messageId, role: 'assistant', content: '', isTyping: true }])
    typingRef.current = setInterval(() => {
      i += 4; const done = i >= fullText.length
      setChatMessages(prev => prev.map(m => m.id === messageId ? { ...m, content: done ? fullText : fullText.slice(0, i), isTyping: !done } : m))
      if (done) { clearInterval(typingRef.current!); typingRef.current = null }
    }, 25)
  }, [])

  const sendChatMessage = useCallback(async (text: string) => {
    if (!text.trim() || isChatLoading) return
    setChatMessages(prev => [...prev, { id: Date.now().toString(), role: 'user', content: text.trim() }])
    setChatInput(''); setIsChatLoading(true)
    try {
      const msgs = chatMessages.flatMap(m => m.id !== 'welcome' ? [{ role: m.role, content: m.content }] : [])
      msgs.push({ role: 'user', content: text.trim() })
      const reply = await callAI(msgs, `Ты — Ассистент видеоконференции. Анализируй транскрипцию, отвечай структурировано. Используй Markdown: заголовки ##, **жирный**, списки, \`код\`, таблицы. Русский.\n\nТРАНСКРИПЦИЯ:\n${transcriptContext()}`)
      typeMessage(reply || 'Не удалось получить ответ.', (Date.now() + 1).toString())
    } catch (e: any) {
      setChatMessages(prev => [...prev, { id: (Date.now() + 1).toString(), role: 'assistant', content: `Ошибка: ${e?.message || 'Попробуйте позже'}` }])
    } finally { setIsChatLoading(false) }
  }, [chatMessages, isChatLoading, transcriptContext, typeMessage])

  const generateInsights = useCallback(async () => {
    const f = transcriptEntries.filter(e => e.isFinal)
    if (isInsightsLoading || f.length < 2) return
    setIsInsightsLoading(true)
    try {
      const reply = await callAI([{ role: 'user', content: transcriptContext() }],
        'Ты — аналитик встреч. Извлеки: 1.РЕШЕНИЯ (type:"summary") 2.ЗАДАЧИ (type:"task") 3.ИДЕИ (type:"idea"). Макс 10. Верни ТОЛЬКО JSON массив [{type,text}].')
      const m = reply.match(/\[[\s\S]*\]/)
      if (m) {
        const parsed = JSON.parse(m[0]) as { type: string; text: string }[]
        const newInsights = parsed.map((item, i) => ({
          id: `insight-${Date.now()}-${i}`,
          type: (['summary', 'task', 'idea'].includes(item.type) ? item.type : 'summary') as Insight['type'],
          text: item.text,
        }))
        setInsights(newInsights)
        onSyncInsights?.(newInsights)
      }
    } catch {} finally { setIsInsightsLoading(false) }
  }, [isInsightsLoading, transcriptEntries, transcriptContext, onSyncInsights])

  const generateMindMap = useCallback(async () => {
    const f = transcriptEntries.filter(e => e.isFinal)
    if (isMapLoading || f.length < 2) return
    setIsMapLoading(true)
    try {
      const transcript = f.map(e => `[${e.timestamp}] ${e.speaker}: ${e.text}`).join('\n')
      const reply = await callAI([{ role: 'user', content: transcript }],
        `Ты — аналитик встреч. Создай mind-map. Верни ТОЛЬКО JSON: {"root":"Тема","branches":[{"label":"Тема","children":["Пункт"]}]}. Правила: root 2-4 слова, 3-6 branches, 1-4 children по 2-5 слов, русский.`)
      const m = reply.match(/\{[\s\S]*\}/)
      if (m) { const p = JSON.parse(m[0]) as MindMapData; if (p.root && Array.isArray(p.branches)) { setMapData(p); onSyncMindmap?.(p) } }
    } catch (err) { console.warn('MindMap error:', err) }
    finally { setIsMapLoading(false) }
  }, [isMapLoading, transcriptEntries, onSyncMindmap])

  // Auto-generate insights and mindmap when enough transcript data arrives
  useEffect(() => {
    const f = transcriptEntries.filter(e => e.isFinal)
    if (f.length < 2) return
    if (!hasAutoGenerated.current.insights && !isInsightsLoading && insights.length === 0) {
      hasAutoGenerated.current.insights = true
      // react-doctor-disable-next-line react-doctor/no-derived-state react-doctor/no-pass-data-to-parent react-doctor/no-pass-live-state-to-parent
      generateInsights()
    }
    if (!hasAutoGenerated.current.mindmap && !isMapLoading && !mapData) {
      hasAutoGenerated.current.mindmap = true
      // react-doctor-disable-next-line react-doctor/no-derived-state react-doctor/no-pass-data-to-parent react-doctor/no-pass-live-state-to-parent
      generateMindMap()
    }
  // react-doctor-disable-next-line react-doctor/exhaustive-deps
  }, [transcriptEntries])

  return (
    <div className={cn(
      'flex flex-col shrink-0 animate-in slide-in-from-right duration-200',
      'w-full fixed inset-0 z-40 bg-zinc-900/95 backdrop-blur-2xl safe-area-inset safe-area-bottom',
      'md:w-96 md:static md:z-auto md:inset-auto md:my-2 md:mr-2 md:rounded-2xl md:bg-zinc-900/80 md:backdrop-blur-2xl md:ring-1 md:ring-white/[0.08] md:shadow-2xl md:shadow-black/40 md:overflow-hidden'
    )}>
      {isMobile && <div className="swipe-handle" />}
      <div className="px-4 py-3.5 flex items-center justify-between border-b border-white/[0.06]">
        <div className="flex items-center gap-3">
          <div className="size-11 rounded-xl bg-gradient-to-br from-yellow-400 to-orange-500 flex items-center justify-center shadow-lg shadow-yellow-500/20">
            <Bot size={24} className="text-white" /></div>
          <div><h3 className="text-sm font-semibold text-white">Copilot</h3>
            <p className="text-[10px] text-white/40 font-medium">{finalCount > 0 ? `${finalCount} фраз распознано` : 'Ассистент встречи'}</p></div>
        </div>
        <button type="button" onClick={onClose} className="size-11 md:w-8 md:h-8 rounded-xl hover:bg-white/[0.06] flex items-center justify-center text-white/40 hover:text-white/70 transition-colors"><X size={16} /></button>
      </div>
      <div className="flex border-b border-white/[0.06]">
        {copilotTabs.map(tab => (
          <button type="button" key={tab.id} onClick={() => setActiveTab(tab.id)}
            className={cn('flex-1 py-3.5 flex flex-col items-center gap-1.5 text-[9px] font-semibold uppercase tracking-widest border-b-2 transition-colors',
              activeTab === tab.id ? 'border-yellow-400 text-white' : 'border-transparent text-white/30 hover:text-white/50')}>
            <tab.icon size={18} />{tab.label}
          </button>
        ))}
      </div>
      <div className="flex-1 overflow-hidden flex flex-col">
        {activeTab === 'transcript' && (
          <div className="flex-1 flex flex-col overflow-hidden">
            {transcriptEntries.filter(e => e.isFinal).length > 0 && (
              <div className="flex items-center justify-end px-4 pt-3 pb-1">
                <button type="button" onClick={saveTranscript} className="text-[10px] text-white/30 hover:text-white/60 flex items-center gap-1.5 px-2.5 py-1 rounded-lg hover:bg-white/[0.04] transition-colors" title="Сохранить эфир">
                  <Download size={14} /> Сохранить</button>
              </div>
            )}
            <div ref={transcriptScrollRef} className="flex-1 overflow-y-auto px-4 pb-4 space-y-3">
            {transcriptEntries.length === 0 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <div className="size-14 rounded-2xl bg-white/[0.04] flex items-center justify-center mb-3">
                  <MessageSquare size={22} className="text-white/15" />
                </div>
                <p className="text-xs text-white/30">Включите микрофон для транскрипции</p></div>
            ) : transcriptEntries.map(entry => (
              <div key={entry.id} className="space-y-1 p-2.5 rounded-xl hover:bg-white/[0.02] transition-colors">
                <div className="flex items-center gap-2">
                  <span className="text-[10px] font-semibold text-white/50">{entry.speaker}</span>
                  <span className="text-[9px] font-mono text-white/20">{entry.timestamp}</span>
                  {!entry.isFinal && <span className="text-[8px] text-yellow-400/70 uppercase tracking-widest font-bold px-1.5 py-0.5 rounded-full bg-yellow-500/10">live</span>}
                </div>
                <p className={cn('text-xs leading-relaxed', entry.isFinal ? 'text-white/60' : 'text-white/30 italic')}>
                  {entry.text}{!entry.isFinal && <span className="animate-pulse ml-0.5 text-yellow-400/40">|</span>}</p>
              </div>
            ))}
            </div>
          </div>
        )}
        {activeTab === 'chat' && (
          <div className="flex-1 flex flex-col overflow-hidden">
            <div ref={chatScrollRef} className="flex-1 overflow-y-auto p-4 space-y-3">
              {chatMessages.map(msg => (
                <div key={msg.id} className={cn('flex gap-2.5', msg.role === 'user' && 'flex-row-reverse')}>
                  {msg.role === 'assistant' && <div className="size-8 rounded-xl bg-gradient-to-br from-yellow-400 to-orange-500 flex items-center justify-center shrink-0 shadow-md shadow-yellow-500/20"><Sparkles size={16} className="text-white" /></div>}
                  <div className={cn('max-w-[85%] p-3 rounded-2xl text-xs leading-relaxed', msg.role === 'user' ? 'bg-yellow-500/10 ring-1 ring-yellow-500/15 rounded-tr-sm text-white/90 whitespace-pre-wrap' : 'bg-white/[0.05] ring-1 ring-white/[0.06] rounded-tl-sm text-white/70')}>
                    {msg.role === 'assistant' ? (
                      <div className="prose-copilot"><ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]} components={markdownComponents}>{msg.content}</ReactMarkdown>{msg.isTyping && <span className="animate-pulse ml-0.5 text-yellow-400/40">|</span>}</div>
                    ) : (<>{msg.content}</>)}</div>
                </div>
              ))}
              {isChatLoading && !chatMessages.some(m => m.isTyping) && (
                <div className="flex gap-2.5"><div className="size-8 rounded-xl bg-gradient-to-br from-yellow-400 to-orange-500 flex items-center justify-center shrink-0 shadow-md shadow-yellow-500/20"><Loader2 size={16} className="text-white animate-spin" /></div>
                  <div className="p-3 rounded-2xl rounded-tl-sm bg-white/[0.05] ring-1 ring-white/[0.06]"><div className="flex gap-1.5">{['d0','d1','d2'].map((k,j)=><div key={k} className="size-1.5 rounded-full bg-white/20 animate-pulse" style={{animationDelay:`${j*0.2}s`}}/>)}</div></div></div>)}
              {chatMessages.length <= 2 && !isChatLoading && (
                <div className="flex flex-wrap gap-2 pt-2">
                  {['Какие задачи?', 'Краткое резюме', 'Ключевые решения'].map(chip => (
                    <button type="button" key={chip} onClick={() => sendChatMessage(chip)}
                      className="px-3.5 py-2 rounded-xl text-[10px] font-semibold bg-white/[0.04] ring-1 ring-white/[0.06] text-white/40 hover:text-white hover:ring-yellow-500/30 hover:bg-yellow-500/5 transition-all">{chip}</button>
                  ))}
                </div>)}
            </div>
            <div className="px-4 pb-3">
              <div className="rounded-2xl p-1 flex items-center bg-white/[0.05] ring-1 ring-white/[0.08]">
                <input aria-label="Спросите..." type="text" placeholder="Спросите..." className="meeting-input flex-1 bg-transparent border-none outline-none px-3 py-2 text-xs text-white placeholder-white/25"
                  value={chatInput} onChange={e => setChatInput(e.target.value)} onKeyDown={e => e.key === 'Enter' && sendChatMessage(chatInput)} disabled={isChatLoading} />
                <button type="button" onClick={() => sendChatMessage(chatInput)} disabled={isChatLoading || !chatInput.trim()}
                  className="size-8 rounded-xl flex items-center justify-center bg-yellow-500 text-black hover:bg-yellow-400 disabled:opacity-30 disabled:bg-white/[0.06] transition-all shadow-lg shadow-yellow-500/20 disabled:shadow-none">
                  {isChatLoading ? <Loader2 size={12} className="animate-spin text-white" /> : <Send size={12} />}</button>
              </div>
            </div>
          </div>
        )}
        {activeTab === 'insights' && (
          <div className="flex-1 overflow-y-auto p-4 space-y-3">
            {transcriptEntries.filter(e => e.isFinal).length < 2 ? (
              <div className="flex flex-col items-center justify-center py-16 text-center">
                <div className="size-14 rounded-2xl bg-white/[0.04] flex items-center justify-center mb-3"><Zap size={22} className="text-white/15" /></div>
                <p className="text-xs text-white/30">Недостаточно данных</p></div>
            ) : (<>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2"><Sparkles size={18} className="text-yellow-400" /><span className="text-xs font-medium text-white/50">Ключевые выводы</span></div>
                <div className="flex items-center gap-2">
                  {insights.length > 0 && (
                    <button type="button" onClick={saveInsights} className="text-[10px] text-white/30 hover:text-white/60 flex items-center gap-1.5 px-2.5 py-1 rounded-lg hover:bg-white/[0.04] transition-colors" title="Сохранить смыслы">
                      <Download size={10} /> Сохранить</button>
                  )}
                  <button type="button" onClick={generateInsights} disabled={isInsightsLoading} className="text-[10px] text-yellow-400/60 hover:text-yellow-400 font-semibold disabled:opacity-40 flex items-center gap-1.5 px-2.5 py-1 rounded-lg hover:bg-yellow-500/5 transition-colors">
                    {isInsightsLoading ? <Loader2 size={10} className="animate-spin" /> : <RefreshCw size={10} />} Обновить</button>
                </div>
              </div>
              {isInsightsLoading && insights.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-12"><Loader2 size={28} className="text-yellow-400/30 animate-spin mb-3" /><p className="text-[10px] text-white/20">Анализ...</p></div>
              ) : insights.map(insight => {
                const meta = insightMeta(insight.type)
                return (<div key={insight.id} className={cn('p-3.5 rounded-2xl ring-1', meta.bg, meta.border)}>
                  <div className="flex items-start gap-2.5">
                    <div className={cn('size-7 rounded-lg flex items-center justify-center shrink-0 mt-0.5', meta.bg)}><meta.icon size={16} className={meta.color} /></div>
                    <div><span className={cn('text-[9px] font-bold uppercase tracking-widest opacity-60', meta.color)}>{meta.label}</span>
                      <p className="text-xs text-white/65 leading-relaxed mt-0.5">{insight.text}</p></div>
                  </div></div>)
              })}
            </>)}
          </div>
        )}
        {activeTab === 'mindmap' && <MindMapTab mapData={mapData} isLoading={isMapLoading} transcriptEntries={transcriptEntries}
          isFullscreen={mindmapFullscreen} onToggleFullscreen={toggleMindmapFullscreen} onRegenerate={generateMindMap} />}
      </div>
      <div className="px-4 py-2.5 border-t border-white/[0.06] flex items-center justify-center gap-2">
        <div className="relative">
          <div className="size-1.5 rounded-full bg-yellow-400" />
          <div className="absolute inset-0 size-1.5 rounded-full bg-yellow-400 animate-ping opacity-40" />
        </div>
        <p className="text-[9px] tracking-[0.15em] uppercase font-medium text-white/20">Copilot • Траектория</p>
      </div>
    </div>
  )
}

/* ─── WaitingRoom ───────────────────────────────────────── */

function WaitingRoom({ roomId, userName, isGuest, onJoin, onCancel, onNameChange }: {
  roomId: string; userName: string; isGuest: boolean
  onJoin: (opts: { isMuted: boolean; isCameraOff: boolean }) => void
  onCancel: () => void; onNameChange?: (name: string) => void
}) {
  const [cb, setCb] = useState({
    isMuted: false, isCameraOff: false, showSettings: false,
    devices: { cameras: [] as MediaDeviceInfo[], mics: [] as MediaDeviceInfo[] },
    selectedCamera: '', selectedMic: '', codeCopied: false,
  })
  const { isMuted, isCameraOff, showSettings, devices, selectedCamera, selectedMic, codeCopied } = cb
  const setIsMuted = (v: boolean) => setCb(s => ({ ...s, isMuted: v }))
  const setIsCameraOff = (v: boolean) => setCb(s => ({ ...s, isCameraOff: v }))
  const setShowSettings = (v: boolean) => setCb(s => ({ ...s, showSettings: v }))
  const setDevices = (v: typeof cb.devices) => setCb(s => ({ ...s, devices: v }))
  const setSelectedCamera = (v: string) => setCb(s => ({ ...s, selectedCamera: v }))
  const setSelectedMic = (v: string) => setCb(s => ({ ...s, selectedMic: v }))
  const setCodeCopied = (v: boolean) => setCb(s => ({ ...s, codeCopied: v }))
  const videoRef = useRef<HTMLVideoElement>(null)
  const streamRef = useRef<MediaStream | null>(null)

  const startPreview = useCallback(async () => {
    if (streamRef.current) { streamRef.current.getTracks().forEach(t => t.stop()); streamRef.current = null }
    if (isCameraOff) { if (videoRef.current) videoRef.current.srcObject = null; return }
    try {
      const videoC = selectedCamera
        ? { deviceId: { exact: selectedCamera } }
        : isIOS ? { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } : true
      const stream = await navigator.mediaDevices.getUserMedia({
        video: videoC,
        audio: selectedMic ? { deviceId: { exact: selectedMic }, ...AUDIO_CONSTRAINTS } : AUDIO_CONSTRAINTS,
      })
      streamRef.current = stream
      if (videoRef.current) { videoRef.current.srcObject = stream; videoRef.current.play().catch(() => {}) }
      const all = await navigator.mediaDevices.enumerateDevices()
      setDevices({ cameras: all.filter(d => d.kind === 'videoinput'), mics: all.filter(d => d.kind === 'audioinput') })
    } catch (e) { console.error('Camera error:', e) }
  }, [isCameraOff, selectedCamera, selectedMic])

  // react-doctor-disable-next-line react-doctor/exhaustive-deps
  useEffect(() => { startPreview(); return () => { streamRef.current?.getTracks().forEach(t => t.stop()); streamRef.current = null } }, [startPreview])

  const copyCode = () => { navigator.clipboard.writeText(`${window.location.origin}/meeting/${roomId}`); setCodeCopied(true); setTimeout(() => setCodeCopied(false), 2000) }

  return (
    <div className="min-h-screen min-h-[100dvh] bg-background flex items-center justify-center p-4 safe-area-inset">
      <div className="max-w-4xl w-full grid grid-cols-1 lg:grid-cols-2 gap-6 lg:gap-8 items-center">
        <div className="space-y-4">
          <div className="text-center lg:text-left space-y-1">
            <h2 className="text-xl sm:text-2xl font-bold">Подготовка к встрече</h2>
            <p className="text-sm text-muted-foreground">Комната: <span className="font-medium text-yellow-400">{roomId.slice(0, 8)}…</span></p>
          </div>
          <div className="relative aspect-video rounded-2xl overflow-hidden bg-muted border">
            {isCameraOff ? (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3">
                <div className="size-14 sm:w-16 sm:h-16 rounded-full bg-muted-foreground/10 flex items-center justify-center"><VideoOff className="size-5 sm:w-6 sm:h-6 text-muted-foreground" /></div>
                <p className="text-xs text-muted-foreground">Камера выключена</p></div>
            ) : <video aria-label="Видео" ref={videoRef} autoPlay muted playsInline className="size-full object-cover scale-x-[-1]" ><track kind="captions" /></video>}
            <div className="absolute bottom-3 left-1/2 -translate-x-1/2 flex items-center gap-2 p-1.5 rounded-2xl bg-black/50 backdrop-blur-sm border border-white/10">
              <button type="button" onClick={() => setIsMuted(!isMuted)} className={cn('size-10 rounded-xl flex items-center justify-center', isMuted ? 'bg-red-500/80 text-white' : 'bg-white/10 text-white hover:bg-white/20')}>
                {isMuted ? <MicOff className="size-4" /> : <Mic className="size-4" />}</button>
              <button type="button" onClick={() => setIsCameraOff(!isCameraOff)} className={cn('size-10 rounded-xl flex items-center justify-center', isCameraOff ? 'bg-red-500/80 text-white' : 'bg-white/10 text-white hover:bg-white/20')}>
                {isCameraOff ? <VideoOff className="size-4" /> : <Video className="size-4" />}</button>
            </div>
          </div>
          <div className="hidden lg:flex items-center gap-2 text-xs text-muted-foreground"><ShieldCheck className="size-3.5" /><span>E2EE шифрование</span></div>
        </div>
        <div className="bg-card border rounded-2xl p-5 sm:p-6 space-y-5 sm:space-y-6">
          <div className="flex items-center justify-between">
            <h3 className="text-base sm:text-lg font-semibold">Присоединиться</h3>
            <button type="button" onClick={onCancel} className="text-muted-foreground hover:text-foreground"><X className="size-5" /></button>
          </div>
          <div className="space-y-2">
            <label htmlFor="meeting-username" className="text-xs text-muted-foreground uppercase tracking-wider">Ваше имя</label>
            {isGuest ? <input id="meeting-username" type="text" value={userName} onChange={e => onNameChange?.(e.target.value)} placeholder="Введите имя"
              className="w-full px-4 py-3 rounded-xl bg-muted border text-sm font-medium outline-none focus:ring-1 focus:ring-primary" />
            : <div className="px-4 py-3 rounded-xl bg-muted border text-sm font-medium">{userName}</div>}
          </div>
          <div className="space-y-2">
            <button type="button" onClick={() => setShowSettings(!showSettings)} className="w-full flex items-center gap-3 p-3 rounded-xl border hover:bg-accent/50 text-left">
              <div className="size-9 rounded-lg bg-yellow-500/10 flex items-center justify-center"><Settings className="size-4 text-yellow-400" /></div>
              <div className="flex-1 min-w-0"><p className="text-xs font-medium">Настройки устройств</p><p className="text-[10px] text-muted-foreground truncate">Камера и микрофон</p></div>
              <ChevronDown className={cn('size-4 text-muted-foreground transition-transform', showSettings && 'rotate-180')} />
            </button>
            {showSettings && (
              <div className="space-y-3 p-4 rounded-xl border bg-muted/30 animate-in fade-in duration-200">
                <DeviceSelect label="Камера" icon={<Video className="size-3.5 text-muted-foreground" />} devices={devices.cameras} value={selectedCamera} onChange={v => { setSelectedCamera(v); localStorage.setItem('trajectory_camera', v) }} />
                <DeviceSelect label="Микрофон" icon={<Mic className="size-3.5 text-muted-foreground" />} devices={devices.mics} value={selectedMic} onChange={v => { setSelectedMic(v); localStorage.setItem('trajectory_mic', v) }} />
              </div>)}
          </div>
          <button type="button" onClick={copyCode} className="w-full flex items-center justify-center gap-2 py-2.5 rounded-xl border text-sm hover:bg-accent/50">
            {codeCopied ? <Check className="size-4 text-green-500" /> : <Copy className="size-4" />} {codeCopied ? 'Скопировано!' : 'Скопировать ссылку'}</button>
          <Button className="w-full h-12 text-sm font-semibold" onClick={() => onJoin({ isMuted, isCameraOff })} disabled={isGuest && !userName.trim()}>Присоединиться к встрече</Button>
        </div>
      </div>
    </div>
  )
}

function DeviceSelect({ label, icon, devices, value, onChange }: { label: string; icon: React.ReactNode; devices: MediaDeviceInfo[]; value: string; onChange: (v: string) => void }) {
  return (<div className="space-y-1"><div className="flex items-center gap-2 ml-0.5">{icon}<span className="text-[10px] uppercase tracking-wider text-muted-foreground font-medium">{label}</span></div>
    <select value={value || devices[0]?.deviceId || ''} onChange={e => onChange(e.target.value)} className="w-full rounded-lg px-3 py-2 text-xs bg-background border outline-none focus:ring-1 focus:ring-primary">
      {devices.map(d => <option key={d.deviceId} value={d.deviceId}>{d.label || `${label} ${devices.indexOf(d) + 1}`}</option>)}
      {devices.length === 0 && <option value="">Нет устройств</option>}
    </select></div>)
}

/* ─── Meeting Chat with emoji, markdown & code ─────────── */

const chatMdComponents = {
  p: ({ children }: any) => <p className="mb-1 last:mb-0">{children}</p>,
  strong: ({ children }: any) => <strong className="font-semibold text-white/90">{children}</strong>,
  em: ({ children }: any) => <em className="italic">{children}</em>,
  h1: ({ children }: any) => <h1 className="text-sm font-bold text-white/90 mb-1 mt-1.5 first:mt-0">{children}</h1>,
  h2: ({ children }: any) => <h2 className="text-[13px] font-bold text-white/90 mb-1 mt-1 first:mt-0">{children}</h2>,
  h3: ({ children }: any) => <h3 className="text-xs font-bold text-white/85 mb-0.5 mt-1 first:mt-0">{children}</h3>,
  ul: ({ children }: any) => <ul className="list-disc list-inside mb-1 space-y-0.5">{children}</ul>,
  ol: ({ children }: any) => <ol className="list-decimal list-inside mb-1 space-y-0.5">{children}</ol>,
  li: ({ children }: any) => <li className="text-xs leading-relaxed">{children}</li>,
  code: ({ inline, className, children }: any) => {
    if (inline) return <code className="px-1 py-0.5 rounded bg-white/10 text-yellow-300 text-[10px] font-mono">{children}</code>
    return (
      <pre className="my-1.5 p-2 rounded-lg bg-black/60 border border-white/10 overflow-x-auto">
        <code className={cn('text-[10px] font-mono leading-relaxed text-white/80', className)}>{children}</code>
      </pre>
    )
  },
  blockquote: ({ children }: any) => <blockquote className="border-l-2 border-yellow-400/40 pl-2 my-1 text-white/50 italic">{children}</blockquote>,
  a: ({ href, children }: any) => <a href={href} target="_blank" rel="noopener noreferrer" className="text-yellow-400 hover:underline">{children}</a>,
}

const ALLOWED_FILE_TYPES = [
  'image/jpeg', 'image/png', 'image/gif', 'image/webp', 'image/svg+xml',
  'application/pdf',
  'text/plain', 'text/csv', 'text/html', 'text/css', 'text/javascript',
  'application/json', 'application/xml',
  'application/msword', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'application/vnd.ms-excel', 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  'application/vnd.ms-powerpoint', 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  'application/zip', 'application/x-rar-compressed',
  'audio/mpeg', 'audio/wav', 'audio/ogg',
  'video/mp4', 'video/webm',
]
const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10 MB

interface ChatFileAttachment {
  name: string
  size: number
  type: string
  url: string // objectURL or data URL for transfer
}

function formatFileSize(bytes: number) {
  if (bytes < 1024) return `${bytes} Б`
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} КБ`
  return `${(bytes / (1024 * 1024)).toFixed(1)} МБ`
}

const isImageFile = (type: string) => type.startsWith('image/')

// Check if message is a single emoji (1-3 emojis, no other text)
const isSingleEmoji = (text: string) => {
  const emojiRegex = /^(?:\p{Emoji_Presentation}|\p{Extended_Pictographic}){1,3}$/u
  return emojiRegex.test(text.trim())
}

function MeetingChat({ messages, input, onInputChange, onSend, onSendFile }: {
  messages: { id: number; sender: string; text: string; time: string; file?: ChatFileAttachment }[]
  input: string; onInputChange: (v: string) => void; onSend: () => void
  onSendFile?: (file: ChatFileAttachment) => void
}) {
  const [showEmoji, setShowEmoji] = useState(false)
  const [pendingFile, setPendingFile] = useState<ChatFileAttachment | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const textareaRef = useRef<HTMLTextAreaElement>(null)
  const emojiRef = useRef<HTMLDivElement>(null)
  const fileInputRef = useRef<HTMLInputElement>(null)

  // Auto-scroll on new messages
  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight
  }, [messages.length])

  // Close emoji picker on outside click
  useEffect(() => {
    if (!showEmoji) return
    const handler = (e: MouseEvent) => {
      if (emojiRef.current && !emojiRef.current.contains(e.target as Node)) setShowEmoji(false)
    }
    document.addEventListener('mousedown', handler)
    return () => document.removeEventListener('mousedown', handler)
  }, [showEmoji])

  // Auto-resize textarea
  useEffect(() => {
    if (textareaRef.current) {
      textareaRef.current.style.height = 'auto'
      textareaRef.current.style.height = Math.min(textareaRef.current.scrollHeight, 120) + 'px'
    }
  }, [input])

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault()
      onSend()
    }
  }

  const handleEmojiSelect = (emoji: any) => {
    onInputChange(input + emoji.native)
    setShowEmoji(false)
    textareaRef.current?.focus()
  }

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0]
    if (!file) return
    if (file.size > MAX_FILE_SIZE) {
      alert('Файл слишком большой. Максимум 10 МБ.')
      return
    }
    if (!ALLOWED_FILE_TYPES.includes(file.type) && file.type !== '') {
      alert('Этот тип файла не поддерживается.')
      return
    }
    const url = URL.createObjectURL(file)
    setPendingFile({ name: file.name, size: file.size, type: file.type, url })
    if (fileInputRef.current) fileInputRef.current.value = ''
  }

  const sendFileMessage = () => {
    if (!pendingFile) return
    onSendFile?.(pendingFile)
    setPendingFile(null)
  }

  const cancelFile = () => {
    if (pendingFile) URL.revokeObjectURL(pendingFile.url)
    setPendingFile(null)
  }


  // Group consecutive messages from the same sender
  const grouped = useMemo(() => {
    const groups: { sender: string; messages: typeof messages }[] = []
    for (const msg of messages) {
      const last = groups[groups.length - 1]
      if (last && last.sender === msg.sender) {
        last.messages.push(msg)
      } else {
        groups.push({ sender: msg.sender, messages: [msg] })
      }
    }
    return groups
  }, [messages])

  return (
    <>
      <div ref={scrollRef} className="flex-1 overflow-y-auto p-4 space-y-4 meeting-scroll">
        {messages.length === 0 && (
          <div className="flex flex-col items-center justify-center mt-16 gap-3">
            <div className="size-14 rounded-2xl bg-white/[0.04] flex items-center justify-center">
              <MessageSquare className="size-6 text-white/15" />
            </div>
            <p className="text-white/30 text-xs">Начните общение</p>
          </div>
        )}
        {grouped.map((group) => {
          const initial = group.sender.charAt(0).toUpperCase()
          return (
            <div key={group.messages[0].id} className="flex gap-3 items-start">
              <div className="size-8 md:w-7 md:h-7 rounded-full bg-gradient-to-br from-yellow-400 to-orange-500 flex items-center justify-center text-[11px] md:text-[10px] font-bold text-white shrink-0 mt-0.5 shadow-md shadow-yellow-500/20">
                {initial}
              </div>
              <div className="flex-1 min-w-0 space-y-0.5">
                <div className="flex items-baseline gap-2">
                  <span className="text-xs font-semibold text-white/90">{group.sender}</span>
                  <span className="text-[10px] text-white/25">{group.messages[0].time}</span>
                </div>
                {group.messages.map(msg => (
                  <div key={msg.id}>
                    {msg.file ? (
                      <div className="mt-1">
                        {isImageFile(msg.file.type) ? (
                          <a href={msg.file.url} target="_blank" rel="noopener noreferrer" className="block">
                            <img src={msg.file.url} alt={msg.file.name} className="max-w-[200px] max-h-[160px] rounded-xl ring-1 ring-white/[0.08] object-cover" />
                          </a>
                        ) : (
                          <a href={msg.file.url} download={msg.file.name}
                            className="flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.04] ring-1 ring-white/[0.06] hover:bg-white/[0.06] transition-colors max-w-[220px]">
                            <div className="size-9 rounded-lg bg-yellow-500/10 flex items-center justify-center shrink-0">
                              <File className="size-4 text-yellow-400" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <p className="text-xs font-medium text-white/80 truncate">{msg.file.name}</p>
                              <p className="text-[10px] text-white/30">{formatFileSize(msg.file.size)}</p>
                            </div>
                            <Download className="size-3.5 text-white/30 shrink-0" />
                          </a>
                        )}
                        {msg.text && <p className="text-[13px] md:text-xs text-white/65 mt-1">{msg.text}</p>}
                      </div>
                    ) : isSingleEmoji(msg.text) ? (
                      <p className="text-3xl leading-normal">{msg.text}</p>
                    ) : (
                      <div className="text-[13px] md:text-xs text-white/65 leading-relaxed chat-msg-md">
                        <ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeHighlight]} components={chatMdComponents}>
                          {msg.text}
                        </ReactMarkdown>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )
        })}
      </div>
      <div className="px-3 pt-3 pb-3 mb-2 md:mb-3 border-t border-white/[0.06] safe-area-bottom relative">
        {showEmoji && (
          <div ref={emojiRef} className="absolute bottom-full left-2 right-2 mb-2 z-50">
            <Picker data={data} onEmojiSelect={handleEmojiSelect} theme="dark" locale="ru"
              previewPosition="none" skinTonePosition="none" maxFrequentRows={2}
              perLine={isMobileCheck() ? 7 : 8} />
          </div>
        )}
        {/* File preview */}
        {pendingFile && (
          <div className="mb-2 flex items-center gap-2.5 p-2.5 rounded-xl bg-white/[0.04] ring-1 ring-white/[0.06] animate-in fade-in duration-150">
            {isImageFile(pendingFile.type) ? (
              <img src={pendingFile.url} alt={pendingFile.name} className="size-10 rounded-lg object-cover ring-1 ring-white/[0.08]" />
            ) : (
              <div className="size-10 rounded-lg bg-yellow-500/10 flex items-center justify-center shrink-0">
                <File className="size-4 text-yellow-400" />
              </div>
            )}
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-white/70 truncate">{pendingFile.name}</p>
              <p className="text-[10px] text-white/30">{formatFileSize(pendingFile.size)}</p>
            </div>
            <button type="button" onClick={cancelFile} className="size-7 rounded-lg hover:bg-white/[0.06] flex items-center justify-center text-white/30 hover:text-white/60 transition-colors shrink-0">
              <X className="size-3.5" />
            </button>
            <button type="button" onClick={sendFileMessage} className="size-8 rounded-xl bg-yellow-500 flex items-center justify-center hover:bg-yellow-400 shrink-0 transition-all shadow-lg shadow-yellow-500/20">
              <Send className="size-3.5 text-black" />
            </button>
          </div>
        )}
        <input aria-label="Выбор файла" ref={fileInputRef} type="file" className="hidden"
          accept={ALLOWED_FILE_TYPES.join(',')}
          onChange={handleFileSelect} />
        <div className="flex gap-1.5 items-end bg-white/[0.05] rounded-2xl p-1.5 ring-1 ring-white/[0.06]">
          <button type="button" onClick={() => setShowEmoji(!showEmoji)}
            className={cn('size-9 rounded-xl flex items-center justify-center shrink-0 transition-colors',
              showEmoji ? 'bg-yellow-500/15 text-yellow-400' : 'text-white/30 hover:text-white/50 hover:bg-white/[0.04]')}>
            <Smile className="size-4" />
          </button>
          <button type="button" onClick={() => fileInputRef.current?.click()}
            className="size-11 md:w-9 md:h-9 rounded-xl flex items-center justify-center shrink-0 text-white/30 hover:text-white/50 hover:bg-white/[0.04] transition-colors">
            <Paperclip className="size-4" />
          </button>
          <textarea aria-label="Сообщение..." ref={textareaRef} value={input} onChange={e => onInputChange(e.target.value)}
            onKeyDown={handleKeyDown} placeholder="Сообщение..."
            rows={1}
            className="meeting-input flex-1 bg-transparent py-2 px-1 text-sm md:text-xs outline-none resize-none max-h-[120px] leading-relaxed placeholder:text-white/25" />
          <button type="button" onClick={onSend} disabled={!input.trim()}
            className="size-11 md:w-9 md:h-9 rounded-xl bg-yellow-500 flex items-center justify-center hover:bg-yellow-400 disabled:opacity-30 disabled:bg-white/[0.06] shrink-0 transition-all shadow-lg shadow-yellow-500/20 disabled:shadow-none">
            <Send className="size-3.5 text-black" />
          </button>
        </div>
      </div>
    </>
  )
}

// Helper — can't use hook outside component
function isMobileCheck() { return window.innerWidth <= 768 }

/* ─── Meeting data persistence (localStorage with 6h TTL) ── */

const MEETING_TTL_MS = 6 * 60 * 60 * 1000 // 6 hours

interface MeetingStoredData {
  chatMessages: any[]
  transcriptEntries: TranscriptEntry[]
  copilotChat: any[]
  copilotInsights: any[]
  copilotMindmap: any | null
  createdAt: number
}

function getMeetingStorageKey(roomId: string) { return `trajectory_meeting_${roomId}` }

function loadMeetingData(roomId: string): MeetingStoredData | null {
  try {
    const raw = localStorage.getItem(getMeetingStorageKey(roomId))
    if (!raw) return null
    const data = JSON.parse(raw) as MeetingStoredData
    // Check TTL
    if (Date.now() - data.createdAt > MEETING_TTL_MS) {
      localStorage.removeItem(getMeetingStorageKey(roomId))
      return null
    }
    return data
  } catch { return null }
}

function saveMeetingData(roomId: string, data: Partial<MeetingStoredData>) {
  try {
    const existing = loadMeetingData(roomId)
    const merged: MeetingStoredData = {
      chatMessages: data.chatMessages ?? existing?.chatMessages ?? [],
      transcriptEntries: data.transcriptEntries ?? existing?.transcriptEntries ?? [],
      copilotChat: data.copilotChat ?? existing?.copilotChat ?? [],
      copilotInsights: data.copilotInsights ?? existing?.copilotInsights ?? [],
      copilotMindmap: data.copilotMindmap !== undefined ? data.copilotMindmap : (existing?.copilotMindmap ?? null),
      createdAt: existing?.createdAt ?? Date.now(),
    }
    localStorage.setItem(getMeetingStorageKey(roomId), JSON.stringify(merged))
  } catch {}
}

// Cleanup expired meetings on load
function cleanupExpiredMeetings() {
  try {
    const keys = Object.keys(localStorage).filter(k => k.startsWith('trajectory_meeting_'))
    for (const key of keys) {
      try {
        const raw = localStorage.getItem(key)
        if (!raw) continue
        const data = JSON.parse(raw)
        if (Date.now() - data.createdAt > MEETING_TTL_MS) localStorage.removeItem(key)
      } catch { localStorage.removeItem(key) }
    }
  } catch {}
}
cleanupExpiredMeetings()

/* ─── Main MeetingRoom page ─────────────────────────────── */

const formatDuration = (s: number) => [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map(v => String(v).padStart(2, '0')).join(':')

export default function MeetingRoomPage() {
  const { roomId } = useParams<{ roomId: string }>()
  const navigate = useNavigate()
  const { user, token } = useAppStore()
  const isMobile = useIsMobile()
  const isTablet = useIsTablet()
  const isLandscape = useIsLandscape()
  const isTouchDevice = isMobile || isTablet
  const mobilePanelRef = useRef<HTMLDivElement>(null)
  const whiteboardRef = useRef<WhiteboardPanelHandle | null>(null)
  const boardShareTrackRef = useRef<LocalVideoTrack | null>(null)

  const isGuest = !user || !token
  const storedData = useMemo(() => roomId ? loadMeetingData(roomId) : null, [roomId])

  type ChatMsg2 = { id: string | number; sender: string; text: string; time: string; file?: ChatFileAttachment }
  type LayoutMode2 = 'auto' | 'spotlight' | 'sidebar' | 'grid'
  const [mr, setMr] = useState({
    guestName: localStorage.getItem('trajectory_guest_name') || '',
    guestId: null as string | null,
    phase: 'waiting' as 'waiting' | 'meeting',
    isMuted: false, isCameraOff: false, isSharing: false, isFullscreen: false,
    showChat: false, showParticipants: false, showCopilot: false, showWhiteboard: false,
    layoutMode: 'auto' as LayoutMode2,
    showLayoutMenu: false, showMobileMore: false,
    layoutMenuPos: null as { top: number; right: number } | null,
    chatMessages: (storedData?.chatMessages ?? []) as ChatMsg2[],
    unreadChat: 0, chatInput: '', linkCopied: false, duration: 0,
    peers: [] as Peer[], meetingInfo: null as { title: string; host_id: string } | null,
    transcriptEntries: (storedData?.transcriptEntries ?? []) as TranscriptEntry[],
    isRecording: false, recordingDuration: 0,
  })
  const { guestName, guestId, phase, isMuted, isCameraOff, isSharing, isFullscreen,
    showChat, showParticipants, showCopilot, showWhiteboard, layoutMode,
    showLayoutMenu, showMobileMore, layoutMenuPos,
    chatMessages, unreadChat, chatInput, linkCopied, duration,
    // react-doctor-disable-next-line react-doctor/no-event-handler
    peers, meetingInfo, transcriptEntries, isRecording, recordingDuration } = mr
  const displayName = isGuest ? guestName : (user?.name || 'Пользователь')
  const effectiveId = isGuest ? (guestId || 'guest') : user!.id
  const setGuestName = (v: string) => setMr(s => ({ ...s, guestName: v }))
  const setGuestId = (v: string | null) => setMr(s => ({ ...s, guestId: v }))
  const setPhase = (v: 'waiting' | 'meeting') => setMr(s => ({ ...s, phase: v }))
  const phaseRef = useRef(phase)
  useEffect(() => { phaseRef.current = phase }, [phase])
  const setIsMuted = (v: boolean) => setMr(s => ({ ...s, isMuted: v }))
  const setIsCameraOff = (v: boolean) => setMr(s => ({ ...s, isCameraOff: v }))
  const setIsSharing = (v: boolean) => setMr(s => ({ ...s, isSharing: v }))
  const setIsFullscreen = (v: boolean) => setMr(s => ({ ...s, isFullscreen: v }))
  const setShowChat = (v: boolean) => setMr(s => ({ ...s, showChat: v }))
  const setShowParticipants = (v: boolean) => setMr(s => ({ ...s, showParticipants: v }))
  const setShowCopilot = (v: boolean) => setMr(s => ({ ...s, showCopilot: v }))
  const setShowWhiteboard = (v: boolean) => setMr(s => ({ ...s, showWhiteboard: v }))

  const setLayoutMode = (v: LayoutMode2) => setMr(s => ({ ...s, layoutMode: v }))
  const setShowLayoutMenu = (v: boolean) => setMr(s => ({ ...s, showLayoutMenu: v }))
  const setShowMobileMore = (v: boolean) => setMr(s => ({ ...s, showMobileMore: v }))
  const setLayoutMenuPos = (v: { top: number; right: number } | null) => setMr(s => ({ ...s, layoutMenuPos: v }))
  const layoutBtnRef = useRef<HTMLButtonElement>(null)
  const setChatMessages = (v: ChatMsg2[] | ((p: ChatMsg2[]) => ChatMsg2[])) => setMr(s => ({ ...s, chatMessages: typeof v === 'function' ? v(s.chatMessages) : v }))
  const setUnreadChat = (v: number | ((p: number) => number)) => setMr(s => ({ ...s, unreadChat: typeof v === 'function' ? v(s.unreadChat) : v }))
  const setChatInput = (v: string) => setMr(s => ({ ...s, chatInput: v }))
  const setLinkCopied = (v: boolean) => setMr(s => ({ ...s, linkCopied: v }))
  const setDuration = (v: number | ((p: number) => number)) => setMr(s => ({ ...s, duration: typeof v === 'function' ? v(s.duration) : v }))
  const setPeers = (v: Peer[] | ((p: Peer[]) => Peer[])) => setMr(s => ({ ...s, peers: typeof v === 'function' ? v(s.peers) : v }))
  const setMeetingInfo = (v: { title: string; host_id: string } | null) => setMr(s => ({ ...s, meetingInfo: v }))
  const setTranscriptEntries = (v: TranscriptEntry[] | ((p: TranscriptEntry[]) => TranscriptEntry[])) => setMr(s => ({ ...s, transcriptEntries: typeof v === 'function' ? v(s.transcriptEntries) : v }))
  const setIsRecording = (v: boolean) => setMr(s => ({ ...s, isRecording: v }))
  const setRecordingDuration = (v: number | ((p: number) => number)) => setMr(s => ({ ...s, recordingDuration: typeof v === 'function' ? v(s.recordingDuration) : v }))
  const recorderRef = useRef<MediaRecorder | null>(null)
  const recordedChunksRef = useRef<Blob[]>([])
  const recordingTimerRef = useRef<ReturnType<typeof setInterval>>()
  const recordingCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const recordingRafRef = useRef<number>(0)
  const recordingAudioCtxRef = useRef<AudioContext | null>(null)
  const recordingVideoEls = useRef<Map<string, HTMLVideoElement> | null>(null)
  if (recordingVideoEls.current === null) recordingVideoEls.current = new Map()

  // Auto-save chat & transcript to localStorage (debounced)
  const saveTimerRef = useRef<ReturnType<typeof setTimeout>>()
  useEffect(() => {
    if (!roomId) return
    clearTimeout(saveTimerRef.current)
    saveTimerRef.current = setTimeout(() => {
      // Filter out file blob URLs (non-transferable) from saved messages
      const saveable = chatMessages.map(m => m.file ? { ...m, file: { ...m.file, url: '' } } : m)
      saveMeetingData(roomId, { chatMessages: saveable, transcriptEntries })
    }, 500)
    return () => clearTimeout(saveTimerRef.current)
  }, [roomId, chatMessages, transcriptEntries])

  type ConnQuality = 'excellent' | 'good' | 'poor' | 'reconnecting' | 'disconnected' | null
  const [connQuality, setConnQuality] = useState<ConnQuality>(null)
  const livekitRoomRef = useRef<Room | null>(null)
  const intentionalLeaveRef = useRef(false)
  const reconnectAttemptsRef = useRef(0)
  const prefetchRef = useRef<Promise<{ token: string; url: string; e2eeKey: ArrayBuffer; turnUsername?: string; turnCredential?: string }> | null>(null)
  const localStreamRef = useRef<MediaStream | null>(null)
  const rawStreamRef = useRef<MediaStream | null>(null)
  const screenStreamRef = useRef<MediaStream | null>(null)
  const localVideoRef = useRef<HTMLVideoElement>(null)
  const chatIdPrefixRef = useRef(`${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
  const chatIdCounterRef = useRef(0)
  const durationRef = useRef<ReturnType<typeof setInterval>>()

  const recognitionRef = useRef<any>(null)
  const transcriptIdRef = useRef(0)
  const currentInterimIdRef = useRef<string | null>(null)
  const handleLeaveRef = useRef<() => void>()

  const closeMobilePanel = useCallback(() => { setShowChat(false); setShowParticipants(false) }, [])
  useSwipeToDismiss(mobilePanelRef, closeMobilePanel, isMobile && (showChat || showParticipants))

  useEffect(() => {
    if (showLayoutMenu && layoutBtnRef.current) {
      const rect = layoutBtnRef.current.getBoundingClientRect()
      // react-doctor-disable-next-line react-doctor/no-chain-state-updates
      setLayoutMenuPos({ top: rect.bottom + 6, right: window.innerWidth - rect.right })
    }
  }, [showLayoutMenu])

  useEffect(() => { if (!roomId) return; api.getMeeting(roomId).then(setMeetingInfo).catch(() => {}) }, [roomId])

  useEffect(() => {
    if (phase !== 'meeting') return
    durationRef.current = setInterval(() => setDuration(d => d + 1), 1000)
    return () => clearInterval(durationRef.current)
  }, [phase])


  // Prefetch LiveKit token during WaitingRoom — only for authenticated users.
  // Guests: token fetched at Join time so the latest guest_name is used.
  const prefetchLiveKitToken = useCallback(() => {
    if (!roomId || prefetchRef.current || !token) return
    const tokenUrl = `/api/calendar/livekit-token?room_id=${encodeURIComponent(roomId)}`
    const headers: Record<string, string> = { 'Authorization': `Bearer ${token}` }
    const tokenPromise = fetch(tokenUrl, { headers })
      .then(r => { if (!r.ok) throw new Error(`Token: ${r.status}`); return r.json() })
    prefetchRef.current = tokenPromise
      .then(async (data) => {
        const e2eeKey = await deriveE2EEKey(roomId, data.e2ee_secret || null)
        console.log('[LiveKit] Token + E2EE key prefetched')
        return { token: data.token, url: data.url, e2eeKey, turnUsername: data.turn_username, turnCredential: data.turn_credential }
      })
      .catch(err => {
        console.warn('[LiveKit] Prefetch failed, will fetch on connect:', err)
        prefetchRef.current = null
        throw err
      })
  }, [roomId, token])

  useEffect(() => {
    if (phase === 'waiting') prefetchLiveKitToken()
  }, [phase, prefetchLiveKitToken])

  /* ─── LiveKit helpers ────────────────────────────────── */

  const buildPeersFromParticipant = useCallback((p: RemoteParticipant): Peer[] => {
    const cameraStream = new MediaStream()
    const screenStream = new MediaStream()
    let hasCameraVideo = false
    let hasScreenVideo = false
    for (const pub of p.trackPublications.values()) {
      const track = pub.track
      if (!track?.mediaStreamTrack) continue
      const isVideoOn = track.kind === Track.Kind.Video && !track.isMuted
      const isScreen = pub.source === Track.Source.ScreenShare || pub.source === Track.Source.ScreenShareAudio
      if (isScreen) {
        screenStream.addTrack(track.mediaStreamTrack)
        if (isVideoOn) hasScreenVideo = true
      } else {
        cameraStream.addTrack(track.mediaStreamTrack)
        if (isVideoOn) hasCameraVideo = true
      }
    }
    const result: Peer[] = []
    result.push({
      id: p.identity, name: p.name || p.identity, avatar: null,
      stream: cameraStream.getTracks().length > 0 ? cameraStream : null, hasVideo: hasCameraVideo,
    })
    if (screenStream.getVideoTracks().length > 0) {
      result.push({
        id: `${p.identity}__screen`, name: `${p.name || p.identity} — Демонстрация`, avatar: null,
        stream: screenStream, hasVideo: hasScreenVideo, isScreenShare: true,
      })
    }
    return result
  }, [])

  const syncPeersFromRoom = useCallback(() => {
    const room = livekitRoomRef.current
    if (!room) return
    const updated: Peer[] = []
    for (const p of room.remoteParticipants.values()) {
      updated.push(...buildPeersFromParticipant(p))
    }
    setPeers(updated)
  }, [buildPeersFromParticipant])

  /* ─── Copilot sync handler ───────────────────────────── */

  const handleCopilotSync = useCallback((data: any) => {
    if (data.data_type === 'transcript' && Array.isArray(data.payload)) {
      setTranscriptEntries(prev => {
        const ids = new Set(prev.map(e => e.id))
        const newEntries = (data.payload as TranscriptEntry[]).filter(e => !ids.has(e.id))
        return newEntries.length > 0 ? [...prev, ...newEntries] : prev
      })
    }
  }, [])

  const broadcastCopilot = useCallback((dataType: string, payload: any) => {
    const room = livekitRoomRef.current
    if (!room) return
    const data = JSON.stringify({ type: 'copilot_sync', data_type: dataType, payload })
    room.localParticipant.publishData(new TextEncoder().encode(data), { reliable: true })
  }, [])

  const broadcastWhiteboard = useCallback((msg: WbMessage) => {
    const room = livekitRoomRef.current
    if (!room) return
    room.localParticipant.publishData(
      new TextEncoder().encode(JSON.stringify(msg)),
      { reliable: true },
    )
  }, [])

  const handleShareBoard = useCallback(async (stream: MediaStream | null) => {
    const room = livekitRoomRef.current
    if (!room) return
    if (stream) {
      try {
        const [videoTrack] = stream.getVideoTracks()
        const lkTrack = new LocalVideoTrack(videoTrack)
        await room.localParticipant.publishTrack(lkTrack, {
          source: Track.Source.ScreenShare, name: 'whiteboard',
        })
        boardShareTrackRef.current = lkTrack
        setIsSharing(true)
      } catch (err) {
        console.error('[Whiteboard] publishTrack failed', err)
      }
    } else {
      if (boardShareTrackRef.current) {
        await room.localParticipant.unpublishTrack(boardShareTrackRef.current)
        boardShareTrackRef.current.stop()
        boardShareTrackRef.current = null
      }
      setIsSharing(false)
    }
  }, [])

  /* ─── Speech Recognition (Transcription) ────────────── */

  const startRecognition = useCallback(() => {
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SpeechRecognition) { console.warn('SpeechRecognition not supported'); return }
    if (recognitionRef.current) return

    // Don't start speech recognition if there's no active audio track
    const audioTracks = rawStreamRef.current?.getAudioTracks() ?? []
    if (audioTracks.length === 0 || !audioTracks.some(t => t.readyState === 'live')) return

    const recognition = new SpeechRecognition()
    recognition.lang = 'ru-RU'
    recognition.continuous = true
    recognition.interimResults = true
    recognition.maxAlternatives = 1

    recognition.onresult = (event: any) => {
      for (let i = event.resultIndex; i < event.results.length; i++) {
        const result = event.results[i]
        const text = result[0].transcript.trim()
        if (!text) continue

        if (result.isFinal) {
          const interimId = currentInterimIdRef.current
          const entry: TranscriptEntry = {
            id: `${effectiveId}-${++transcriptIdRef.current}`,
            speaker: displayName,
            text,
            timestamp: new Date().toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            isFinal: true,
          }
          setTranscriptEntries(prev => {
            const filtered = interimId ? prev.filter(e => e.id !== interimId) : prev
            return [...filtered, entry]
          })
          currentInterimIdRef.current = null
          broadcastCopilot('transcript', [entry])
        } else {
          if (!currentInterimIdRef.current) currentInterimIdRef.current = `${effectiveId}-interim-${Date.now()}`
          const iid = currentInterimIdRef.current
          const interim: TranscriptEntry = {
            id: iid,
            speaker: displayName,
            text,
            timestamp: new Date().toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit', second: '2-digit' }),
            isFinal: false,
          }
          setTranscriptEntries(prev => {
            // The interim entry being updated is always the most recent one,
            // so a tail check is O(1) instead of scanning the whole list.
            const last = prev.length - 1
            if (last >= 0 && prev[last].id === iid) {
              const next = [...prev]; next[last] = interim; return next
            }
            return [...prev, interim]
          })
        }
      }
    }

    recognition.onerror = (event: any) => {
      if (event.error === 'no-speech' || event.error === 'aborted') return
      // Stop trying if mic access is denied or unavailable
      if (event.error === 'not-allowed' || event.error === 'audio-capture') {
        recognitionRef.current = null
        return
      }
      console.error('Speech recognition error:', event.error)
    }

    recognition.onend = () => {
      if (recognitionRef.current && !isMuted && phase === 'meeting') {
        try { recognition.start() } catch {}
      }
    }

    try { recognition.start(); recognitionRef.current = recognition } catch { /* mic not available */ }
  }, [effectiveId, displayName, broadcastCopilot, isMuted, phase])

  const stopRecognition = useCallback(() => {
    if (recognitionRef.current) {
      recognitionRef.current.onend = null
      try { recognitionRef.current.stop() } catch {}
      recognitionRef.current = null
    }
  }, [])

  // Start/stop recognition based on mic state and meeting phase
  useEffect(() => {
    if (phase === 'meeting' && !isMuted) {
      startRecognition()
    } else {
      stopRecognition()
    }
    return () => { stopRecognition() }
  }, [phase, isMuted, startRecognition, stopRecognition])

  /* ─── LiveKit Room Connection ────────────────────────── */

  const showChatRef = useRef(showChat)
  useEffect(() => { showChatRef.current = showChat }, [showChat])

  const connectLiveKit = useCallback(async () => {
    if (!roomId) return
    intentionalLeaveRef.current = false
    const t0 = performance.now()

    // Disconnect previous room to prevent duplicate listeners
    if (livekitRoomRef.current) {
      livekitRoomRef.current.removeAllListeners()
      livekitRoomRef.current.disconnect()
      livekitRoomRef.current = null
    }

    // Remember what was active — but DON'T stop local preview yet
    const hadVideo = localStreamRef.current?.getVideoTracks().some(t => t.readyState === 'live')
    const hadAudio = localStreamRef.current?.getAudioTracks().some(t => t.enabled)

    try {
      // Await prefetched token + E2EE key, or fetch on demand as fallback
      let livekitToken: string
      let livekitUrl: string
      let e2eeKey: ArrayBuffer
      if (prefetchRef.current) {
        try {
          const prefetched = await prefetchRef.current
          livekitToken = prefetched.token
          livekitUrl = prefetched.url
          e2eeKey = prefetched.e2eeKey
          console.log(`[LiveKit] Using prefetched token + E2EE key: ${Math.round(performance.now() - t0)}ms`)
        } catch {
          prefetchRef.current = null
          throw new Error('Prefetch failed, retrying connect')
        }
      } else {
        let tokenUrl = `/api/calendar/livekit-token?room_id=${encodeURIComponent(roomId)}`
        const headers: Record<string, string> = {}
        if (token) {
          headers['Authorization'] = `Bearer ${token}`
        } else if (guestName) {
          tokenUrl += `&guest_name=${encodeURIComponent(guestName)}`
        }
        const tokenRes = await fetch(tokenUrl, { headers }).then(r => {
          if (!r.ok) throw new Error(`Token: ${r.status}`); return r.json()
        })
        livekitToken = tokenRes.token; livekitUrl = tokenRes.url
        e2eeKey = await deriveE2EEKey(roomId, tokenRes.e2ee_secret || null)
        console.log(`[LiveKit] Token + E2EE key fetched on demand: ${Math.round(performance.now() - t0)}ms`)
      }

      // E2EE: instant SHA-256 derivation from server secret
      const e2eeKeyProvider = new ExternalE2EEKeyProvider()
      await e2eeKeyProvider.setKey(e2eeKey)

      const roomOpts: RoomOptions = {
        e2ee: {
          keyProvider: e2eeKeyProvider,
          worker: new Worker(new URL('livekit-client/e2ee-worker', import.meta.url)),
        },
        adaptiveStream: true,
        dynacast: true,
        videoCaptureDefaults: {
          resolution: VideoPresets.h720.resolution,
          facingMode: 'user',
        },
        publishDefaults: {
          videoCodec: 'vp8' as VideoCodec,
          dtx: true,
          red: true,
          simulcast: true,
          videoSimulcastLayers: [
            { width: 320, height: 180, encoding: { maxBitrate: 150_000, maxFramerate: 15 } },
            { width: 640, height: 360, encoding: { maxBitrate: 500_000, maxFramerate: 24 } },
          ] as Array<{ width: number; height: number; encoding: VideoEncoding }>,
          videoEncoding: {
            maxBitrate: 1_500_000,
            maxFramerate: 30,
          },
          screenShareEncoding: {
            maxBitrate: 3_000_000,
            maxFramerate: 15,
          },
          screenShareSimulcastLayers: [
            { width: 960, height: 540, encoding: { maxBitrate: 800_000, maxFramerate: 10 } },
          ] as Array<{ width: number; height: number; encoding: VideoEncoding }>,
        },
        audioCaptureDefaults: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
          ...(isIOS ? {} : { sampleRate: 48000 }),
          channelCount: 1,
        },
        disconnectOnPageLeave: true,
      }
      const room = new Room(roomOpts)
      livekitRoomRef.current = room

      // Track subscribed/unsubscribed → rebuild peers
      room.on(RoomEvent.TrackSubscribed, () => syncPeersFromRoom())
      room.on(RoomEvent.TrackUnsubscribed, () => syncPeersFromRoom())
      room.on(RoomEvent.TrackMuted, () => syncPeersFromRoom())
      room.on(RoomEvent.TrackUnmuted, () => syncPeersFromRoom())
      room.on(RoomEvent.ParticipantConnected, () => {
        syncPeersFromRoom()
        const strokes = whiteboardRef.current?.getStrokes() ?? []
        const cards = whiteboardRef.current?.getCards() ?? []
        if (strokes.length || cards.length) {
          broadcastWhiteboard({ type: 'wb_full', strokes, cards })
        }
      })
      room.on(RoomEvent.ParticipantDisconnected, () => syncPeersFromRoom())

      // Data channel messages (chat + copilot sync)
      room.on(RoomEvent.DataReceived, (payload: Uint8Array) => {
        try {
          const msg = JSON.parse(new TextDecoder().decode(payload))
          if (msg.type === 'chat' && msg.message) {
            setChatMessages(prev => prev.find(m => m.id === msg.message.id) ? prev : [...prev, msg.message])
            if (!showChatRef.current) setUnreadChat(n => n + 1)
          } else if (msg.type === 'copilot_sync') {
            handleCopilotSync(msg)
          } else if (
            msg.type === 'wb_stroke' || msg.type === 'wb_full' || msg.type === 'wb_clear' ||
            msg.type === 'wb_text_add' || msg.type === 'wb_text_update' || msg.type === 'wb_text_remove'
          ) {
            whiteboardRef.current?.receiveMessage(msg as WbMessage)
          }
        } catch {}
      })

      room.on(RoomEvent.Reconnecting, () => {
        console.log('[LiveKit] Reconnecting...')
        setConnQuality('reconnecting')
      })
      room.on(RoomEvent.Reconnected, () => {
        console.log('[LiveKit] Reconnected successfully')
        reconnectAttemptsRef.current = 0
        setConnQuality('good')
        syncPeersFromRoom()
      })
      room.on(RoomEvent.ConnectionQualityChanged, (_quality, participant) => {
        if (!participant.isLocal) return
        if (_quality === ConnectionQuality.Excellent) setConnQuality('excellent')
        else if (_quality === ConnectionQuality.Good) setConnQuality('good')
        else if (_quality === ConnectionQuality.Poor) {
          console.warn('[LiveKit] Connection quality POOR — possible network issue')
          setConnQuality('poor')
        }
      })
      room.on(RoomEvent.Disconnected, () => {
        livekitRoomRef.current = null
        setPeers([])
        if (!intentionalLeaveRef.current && phaseRef.current === 'meeting') {
          const attempt = reconnectAttemptsRef.current++
          if (attempt >= 12) {
            console.error('[LiveKit] Max reconnect attempts reached, giving up')
            setConnQuality('disconnected')
            return
          }
          // Fast initial reconnect (500ms), exponential backoff, cap at 10s
          const delay = Math.min(500 * Math.pow(1.8, attempt), 10_000)
          console.log(`[LiveKit] Disconnected, reconnecting in ${Math.round(delay)}ms (attempt ${attempt + 1}/12)`)
          setConnQuality('reconnecting')
          setTimeout(() => {
            if (phaseRef.current === 'meeting' && !livekitRoomRef.current && !intentionalLeaveRef.current) {
              prefetchRef.current = null
              connectLiveKit()
            }
          }, delay)
        }
      })

      await room.connect(livekitUrl, livekitToken, {
        rtcConfig: {
          iceServers: [
            { urls: 'stun:x-trajectory.ru:3478' },
            { urls: 'turn:x-trajectory.ru:3478?transport=udp', username: 'livekit', credential: 'livekitturn' },
            { urls: 'turns:x-trajectory.ru:5349?transport=tcp', username: 'livekit', credential: 'livekitturn' },
          ],
          iceTransportPolicy: 'all',
        },
      })
      reconnectAttemptsRef.current = 0
      setConnQuality('good')
      console.log(`[LiveKit] Connected: ${Math.round(performance.now() - t0)}ms`)

      const lp = room.localParticipant

      // Enable E2EE BEFORE publishing tracks to avoid "PC manager is closed" race
      await room.setE2EEEnabled(true)
      console.log(`[LiveKit] E2EE enabled: ${Math.round(performance.now() - t0)}ms`)

      // Publish existing preview tracks directly — no second getUserMedia!
      const existingVideo = rawStreamRef.current?.getVideoTracks()[0]
      const existingAudio = rawStreamRef.current?.getAudioTracks()[0]
      const publishTasks: Promise<unknown>[] = []
      if (existingVideo && hadVideo) {
        publishTasks.push(lp.publishTrack(existingVideo, { source: Track.Source.Camera }))
      } else if (hadVideo) {
        publishTasks.push(lp.setCameraEnabled(true))
      }
      if (existingAudio && hadAudio) {
        publishTasks.push(lp.publishTrack(existingAudio, { source: Track.Source.Microphone }))
      } else if (hadAudio) {
        publishTasks.push(lp.setMicrophoneEnabled(true))
      }
      if (publishTasks.length) await Promise.all(publishTasks)
      console.log(`[LiveKit] Tracks published: ${Math.round(performance.now() - t0)}ms`)

      // If we published existing preview tracks, srcObject is already correct — no blink.
      // Only update if LiveKit acquired new tracks (fallback path).
      if (!existingVideo || !existingAudio) {
        const camPub = lp.getTrackPublication(Track.Source.Camera)
        const micPub = lp.getTrackPublication(Track.Source.Microphone)
        const lkStream = new MediaStream()
        if (camPub?.track?.mediaStreamTrack) lkStream.addTrack(camPub.track.mediaStreamTrack)
        if (micPub?.track?.mediaStreamTrack) lkStream.addTrack(micPub.track.mediaStreamTrack)
        localStreamRef.current = lkStream
        if (localVideoRef.current) {
          localVideoRef.current.srcObject = lkStream
          localVideoRef.current.play().catch(() => {})
        }
      }
    } catch (err) {
      console.error('[LiveKit] Connection error:', err)
    }
  // react-doctor-disable-next-line react-doctor/exhaustive-deps
  }, [token, roomId, guestName, syncPeersFromRoom, handleCopilotSync])

  /* ─── Media ──────────────────────────────────────────── */

  const startLocalMedia = useCallback(async (opts: { isMuted: boolean; isCameraOff: boolean }) => {
    try {
      // On iOS, request video with lower constraints for compatibility
      const videoConstraints = opts.isCameraOff ? false : (isIOS ? { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } } : true)
      const rawStream = await navigator.mediaDevices.getUserMedia({ video: videoConstraints, audio: AUDIO_CONSTRAINTS })
      rawStreamRef.current = rawStream
      if (opts.isMuted) rawStream.getAudioTracks().forEach(t => (t.enabled = false))

      localStreamRef.current = rawStream
      if (localVideoRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current
        // iOS Safari needs explicit play() call after setting srcObject
        try { await localVideoRef.current.play() } catch {}
      }
      setIsMuted(opts.isMuted); setIsCameraOff(opts.isCameraOff)
    } catch (err) {
      console.error('getUserMedia error:', err)
      try { const s = await navigator.mediaDevices.getUserMedia({ audio: AUDIO_CONSTRAINTS }); rawStreamRef.current = s; localStreamRef.current = s; setIsCameraOff(true) } catch {}
    }
  }, [])

  const toggleMute = useCallback(() => {
    const room = livekitRoomRef.current
    rawStreamRef.current?.getAudioTracks().forEach(t => (t.enabled = isMuted))
    if (room) room.localParticipant.setMicrophoneEnabled(isMuted)
    setIsMuted(!isMuted)
  }, [isMuted])

  const toggleCamera = useCallback(async () => {
    const room = livekitRoomRef.current
    if (isCameraOff) {
      try {
        if (room) {
          await room.localParticipant.setCameraEnabled(true)
        }
        // Update local preview
        const camPub = room?.localParticipant.getTrackPublication(Track.Source.Camera)
        const camTrack = camPub?.track?.mediaStreamTrack
        if (camTrack && localStreamRef.current) {
          localStreamRef.current.getVideoTracks().forEach(t => { t.stop(); localStreamRef.current?.removeTrack(t) })
          localStreamRef.current.addTrack(camTrack)
        }
        if (localVideoRef.current && localStreamRef.current) {
          localVideoRef.current.srcObject = null
          localVideoRef.current.srcObject = localStreamRef.current
          localVideoRef.current.play().catch(() => {})
        }
        setIsCameraOff(false)
      } catch (e) { console.error('Camera on error:', e) }
    } else {
      if (room) await room.localParticipant.setCameraEnabled(false)
      localStreamRef.current?.getVideoTracks().forEach(t => { t.stop(); localStreamRef.current?.removeTrack(t) })
      rawStreamRef.current?.getVideoTracks().forEach(t => { t.stop(); rawStreamRef.current?.removeTrack(t) })
      setIsCameraOff(true)
    }
  }, [isCameraOff])

  // Callback ref: attach stream the instant the <video> mounts in DOM
  const localVideoCallbackRef = useCallback((el: HTMLVideoElement | null) => {
    localVideoRef.current = el
    if (el && localStreamRef.current) {
      el.srcObject = localStreamRef.current
      el.play().catch(() => {})
    }
  }, [/* stable — stream is in ref */])

  const toggleScreenShare = useCallback(async () => {
    const room = livekitRoomRef.current
    if (isSharing) {
      screenStreamRef.current?.getTracks().forEach(t => t.stop()); screenStreamRef.current = null
      if (room) await room.localParticipant.setScreenShareEnabled(false)
      setIsSharing(false)
      return
    }
    if (!room) return
    try {
      await room.localParticipant.setScreenShareEnabled(true)
      setIsSharing(true)
    } catch (err) {
      console.error('[ScreenShare] failed', err)
    }
  }, [isSharing])

  const toggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) { document.documentElement.requestFullscreen(); setIsFullscreen(true) }
    else { document.exitFullscreen(); setIsFullscreen(false) }
  }, [])

  /* ─── Recording ──────────────────────────────────────── */

  const startRecording = useCallback(() => {
    // ── Canvas grid: composite all participants ──
    const W = 1920, H = 1080
    const canvas = document.createElement('canvas')
    canvas.width = W; canvas.height = H
    const ctx = canvas.getContext('2d')!
    recordingCanvasRef.current = canvas

    // Create hidden <video> elements for each stream so we can drawImage
    const videoEls = recordingVideoEls.current!
    videoEls.clear()

    const makeVideoEl = (id: string, stream: MediaStream) => {
      const v = document.createElement('video')
      v.srcObject = stream; v.muted = true; v.playsInline = true
      v.play().catch(() => {})
      videoEls.set(id, v)
    }

    if (localStreamRef.current) makeVideoEl('__local__', localStreamRef.current)
    if (screenStreamRef.current) makeVideoEl('__screen__', screenStreamRef.current)
    const room = livekitRoomRef.current
    if (room) {
      for (const p of room.remoteParticipants.values()) {
        const stream = new MediaStream()
        for (const pub of p.trackPublications.values()) {
          if (pub.track?.mediaStreamTrack) stream.addTrack(pub.track.mediaStreamTrack)
        }
        if (stream.getTracks().length > 0) makeVideoEl(p.identity, stream)
      }
    }

    // Draw loop
    const drawFrame = () => {
      ctx.fillStyle = '#111827'; ctx.fillRect(0, 0, W, H)

      // Collect active video sources
      const sources: { id: string; video: HTMLVideoElement; label: string }[] = []

      // Screen share takes a dedicated slot if active
      const screenEl = videoEls.get('__screen__')
      if (screenEl && screenEl.videoWidth > 0) {
        sources.push({ id: '__screen__', video: screenEl, label: 'Демонстрация экрана' })
      }

      const localEl = videoEls.get('__local__')
      if (localEl && localEl.videoWidth > 0 && !isCameraOff) {
        sources.push({ id: '__local__', video: localEl, label: user?.name || guestName || 'Я' })
      }

      for (const peer of peers) {
        const el = videoEls.get(peer.id)
        if (el && el.videoWidth > 0 && peer.hasVideo !== false) {
          sources.push({ id: peer.id, video: el, label: peer.name || 'Участник' })
        }
      }

      if (sources.length === 0) {
        ctx.fillStyle = '#9ca3af'; ctx.font = '32px sans-serif'; ctx.textAlign = 'center'
        ctx.fillText('Запись идёт...', W / 2, H / 2)
      } else {
        // Grid layout
        const n = sources.length
        const cols = n <= 1 ? 1 : n <= 4 ? 2 : 3
        const rows = Math.ceil(n / cols)
        const cellW = W / cols, cellH = H / rows
        const pad = 4

        sources.forEach((src, i) => {
          const col = i % cols, row = Math.floor(i / cols)
          const x = col * cellW + pad, y = row * cellH + pad
          const w = cellW - pad * 2, h = cellH - pad * 2

          // Draw video with cover fit
          const vw = src.video.videoWidth, vh = src.video.videoHeight
          if (vw > 0 && vh > 0) {
            const scale = Math.max(w / vw, h / vh)
            const sw = w / scale, sh = h / scale
            const sx = (vw - sw) / 2, sy = (vh - sh) / 2
            ctx.save()
            ctx.beginPath()
            ctx.roundRect(x, y, w, h, 8)
            ctx.clip()
            ctx.drawImage(src.video, sx, sy, sw, sh, x, y, w, h)
            ctx.restore()
          }

          // Name label
          ctx.fillStyle = 'rgba(0,0,0,0.55)'
          const labelH = 28
          ctx.beginPath()
          ctx.roundRect(x, y + h - labelH, w, labelH, [0, 0, 8, 8])
          ctx.fill()
          ctx.fillStyle = '#fff'; ctx.font = '14px sans-serif'; ctx.textAlign = 'left'
          ctx.fillText(src.label, x + 8, y + h - 8)
        })
      }

      recordingRafRef.current = requestAnimationFrame(drawFrame)
    }
    recordingRafRef.current = requestAnimationFrame(drawFrame)

    // ── Audio: mix local + all remotes ──
    const audioCtx = new AudioContext()
    recordingAudioCtxRef.current = audioCtx
    const dest = audioCtx.createMediaStreamDestination()
    if (localStreamRef.current) {
      const s = audioCtx.createMediaStreamSource(localStreamRef.current); s.connect(dest)
    }
    if (livekitRoomRef.current) {
      for (const p of livekitRoomRef.current.remoteParticipants.values()) {
        const remoteStream = new MediaStream()
        for (const pub of p.trackPublications.values()) {
          if (pub.track?.mediaStreamTrack && pub.track.kind === Track.Kind.Audio) remoteStream.addTrack(pub.track.mediaStreamTrack)
        }
        if (remoteStream.getAudioTracks().length > 0) {
          const s = audioCtx.createMediaStreamSource(remoteStream); s.connect(dest)
        }
      }
    }

    // ── Combine canvas video + mixed audio into one stream ──
    const canvasStream = canvas.captureStream(30)
    const recordStream = new MediaStream()
    canvasStream.getVideoTracks().forEach(t => recordStream.addTrack(t))
    dest.stream.getAudioTracks().forEach(t => recordStream.addTrack(t))

    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp9,opus') ? 'video/webm;codecs=vp9,opus'
      : MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus') ? 'video/webm;codecs=vp8,opus'
      : 'video/webm'

    const recorder = new MediaRecorder(recordStream, { mimeType, videoBitsPerSecond: 3_000_000, audioBitsPerSecond: 128_000 })
    recordedChunksRef.current = []
    recorder.ondataavailable = (e) => { if (e.data.size > 0) recordedChunksRef.current.push(e.data) }
    recorder.start(1000)
    recorderRef.current = recorder
    setIsRecording(true)
    setRecordingDuration(0)
    recordingTimerRef.current = setInterval(() => setRecordingDuration(d => d + 1), 1000)
  }, [peers, isCameraOff, user, guestName])

  const stopRecording = useCallback(() => {
    if (!recorderRef.current) return
    cancelAnimationFrame(recordingRafRef.current)
    recorderRef.current.stop()
    recorderRef.current.onstop = () => {
      const blob = new Blob(recordedChunksRef.current, { type: 'video/webm' })
      const url = URL.createObjectURL(blob)
      const a = document.createElement('a')
      a.href = url
      a.download = `meeting-${roomId?.slice(0, 8)}-${new Date().toISOString().slice(0, 10)}.webm`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      URL.revokeObjectURL(url)
    }
    recorderRef.current = null
    recordingCanvasRef.current = null
    recordingAudioCtxRef.current?.close()
    recordingAudioCtxRef.current = null
    for (const v of recordingVideoEls.current!.values()) { v.srcObject = null }
    recordingVideoEls.current!.clear()
    setIsRecording(false)
    clearInterval(recordingTimerRef.current)
  }, [roomId])

  /* ─── Chat ───────────────────────────────────────────── */

  const sendChat = () => {
    if (!chatInput.trim()) return
    const msg = { id: `${chatIdPrefixRef.current}-${++chatIdCounterRef.current}`, sender: displayName, text: chatInput.trim(), time: new Date().toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' }) }
    setChatMessages(prev => [...prev, msg])
    const room = livekitRoomRef.current
    if (room) {
      const data = new TextEncoder().encode(JSON.stringify({ type: 'chat', message: msg }))
      room.localParticipant.publishData(data, { reliable: true })
    }
    setChatInput('')
  }

  const sendFileChat = useCallback((file: ChatFileAttachment) => {
    const msg = {
      id: `${chatIdPrefixRef.current}-${++chatIdCounterRef.current}`,
      sender: displayName,
      text: '',
      time: new Date().toLocaleTimeString('ru', { hour: '2-digit', minute: '2-digit' }),
      file,
    }
    setChatMessages(prev => [...prev, msg])
    const room = livekitRoomRef.current
    if (room) {
      const data = new TextEncoder().encode(JSON.stringify({ type: 'chat', message: msg }))
      room.localParticipant.publishData(data, { reliable: true })
    }
  }, [displayName])

  useEffect(() => {
    if (phase === 'meeting' && localStreamRef.current && localVideoRef.current) {
      localVideoRef.current.srcObject = localStreamRef.current
      localVideoRef.current.play().catch(() => {})
    }
  }, [phase, isCameraOff])

  const handleJoin = useCallback(async (opts: { isMuted: boolean; isCameraOff: boolean }) => {
    if (isGuest) localStorage.setItem('trajectory_guest_name', guestName)
    await startLocalMedia(opts)
    setPhase('meeting')
    connectLiveKit()
  }, [startLocalMedia, connectLiveKit, isGuest, guestName])

  const handleLeave = useCallback(() => {
    intentionalLeaveRef.current = true
    if (isRecording) stopRecording()
    stopRecognition()
    localStreamRef.current?.getTracks().forEach(t => t.stop())
    rawStreamRef.current?.getTracks().forEach(t => t.stop())
    screenStreamRef.current?.getTracks().forEach(t => t.stop())
    livekitRoomRef.current?.removeAllListeners()
    livekitRoomRef.current?.disconnect()
    livekitRoomRef.current = null
    clearInterval(durationRef.current)
    if (isGuest) window.location.href = '/'; else navigate(-1)
  // react-doctor-disable-next-line react-doctor/exhaustive-deps
  }, [roomId, navigate, isGuest, isRecording, stopRecording, stopRecognition])

  handleLeaveRef.current = handleLeave

  useEffect(() => () => {
    localStreamRef.current?.getTracks().forEach(t => t.stop()); rawStreamRef.current?.getTracks().forEach(t => t.stop())
    screenStreamRef.current?.getTracks().forEach(t => t.stop())
    livekitRoomRef.current?.disconnect(); livekitRoomRef.current = null
    clearInterval(durationRef.current); clearInterval(recordingTimerRef.current)
  }, [])

  if (!roomId) return null

  if (phase === 'waiting') {
    return <WaitingRoom roomId={roomId} userName={isGuest ? guestName : (user?.name || 'Пользователь')} isGuest={isGuest}
      onJoin={handleJoin} onCancel={() => isGuest ? (window.location.href = '/') : navigate(-1)} onNameChange={isGuest ? setGuestName : undefined} />
  }

  const allParticipants = [
    { id: effectiveId, name: displayName, avatar: user?.avatar_url || null, isLocal: true },
    ...peers.map(p => ({ id: p.id, name: p.name, avatar: p.avatar, isLocal: false })),
  ]

  // Adaptive grid
  const totalVideos = 1 + peers.length
  const autoGridCols = isMobile
    ? (totalVideos <= 2 ? 1 : 2)
    : isTablet
      ? (totalVideos <= 2 ? 1 : 2)
      : (totalVideos <= 1 ? 1 : totalVideos <= 4 ? 2 : totalVideos <= 9 ? 3 : 4)

  const remoteScreenPeer = peers.find(p => p.isScreenShare)
  const isSpotlight = layoutMode === 'spotlight' || (layoutMode === 'auto' && (isSharing || !!remoteScreenPeer))
  const isSidebarLayout = layoutMode === 'sidebar'
  const gridCols = layoutMode === 'grid'
    ? (isMobile ? 2 : totalVideos <= 4 ? 2 : totalVideos <= 9 ? 3 : 4)
    : autoGridCols

  // On mobile, show sidebar as overlay
  const hasSidebar = (showChat || showParticipants || showCopilot || showWhiteboard)

  return (
    <div className="meeting-container bg-[#0a0a0a] text-white flex flex-col">
      {/* Header */}
      <div className="flex items-center justify-between px-4 md:px-5 py-2.5 bg-zinc-900/60 backdrop-blur-2xl border-b border-white/[0.06] shrink-0 safe-area-inset meeting-header-landscape">
        <div className="flex items-center gap-2.5 md:gap-3 min-w-0 pl-3">
          <div className="relative flex items-center justify-center shrink-0" title={connQuality === 'excellent' ? 'Отличное соединение' : connQuality === 'good' ? 'Хорошее соединение' : connQuality === 'poor' ? 'Слабое соединение' : connQuality === 'reconnecting' ? 'Переподключение...' : 'Нет соединения'}>
            <div className={cn('size-2 rounded-full', connQuality === 'poor' ? 'bg-amber-400' : connQuality === 'reconnecting' ? 'bg-amber-400' : connQuality === 'disconnected' ? 'bg-red-400' : 'bg-emerald-400')} />
            <div className={cn('absolute size-2 rounded-full opacity-40', connQuality === 'poor' ? 'bg-amber-400' : connQuality === 'reconnecting' ? 'bg-amber-400 animate-pulse' : connQuality === 'disconnected' ? 'bg-red-400' : 'bg-emerald-400 animate-ping')} />
          </div>
          <span className="text-xs md:text-sm font-semibold truncate max-w-[140px] md:max-w-[240px]">{meetingInfo?.title || 'Видеоконференция'}</span>
          <div className="px-2 py-0.5 rounded-md bg-white/[0.06] shrink-0">
            <span className="text-[10px] md:text-xs text-white/50 font-mono tabular-nums">{formatDuration(duration)}</span>
          </div>
          {isRecording && (
            <div className="flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-red-500/15 border border-red-500/25 shrink-0">
              <Circle className="size-2 text-red-500 fill-red-500 animate-pulse" />
              <span className="text-[9px] md:text-[10px] text-red-400 font-mono tabular-nums">{formatDuration(recordingDuration)}</span>
            </div>
          )}
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {!isMobile && (
            <button type="button" ref={layoutBtnRef} onClick={() => setShowLayoutMenu(m => !m)} className="size-8 rounded-lg flex items-center justify-center hover:bg-white/10">
              {layoutMode === 'spotlight' ? <Focus className="size-4" /> : layoutMode === 'sidebar' ? <PanelRight className="size-4" /> : layoutMode === 'grid' ? <LayoutGrid className="size-4" /> : <GalleryHorizontalEnd className="size-4" />}
            </button>
          )}
          {!isMobile && (
            <button type="button" onClick={toggleFullscreen} className="size-8 rounded-lg flex items-center justify-center hover:bg-white/10">
              {isFullscreen ? <Minimize className="size-4" /> : <Maximize className="size-4" />}</button>
          )}
        </div>
      </div>

      {/* Main */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Video grid */}
        <div className="flex-1 p-2 md:p-4 overflow-hidden">
          {isSpotlight ? (
            /* Spotlight layout: one big + strip of small */
            <div className="size-full flex flex-col gap-2 md:gap-3">
              <div className="meeting-video-tile flex-1 relative rounded-2xl md:rounded-[20px] overflow-hidden bg-zinc-800/80 ring-1 ring-white/[0.08] shadow-lg shadow-black/20">
                {remoteScreenPeer ? (
                  /* Remote screen share — show as main video */
                  <video aria-label="Видео" autoPlay playsInline className="size-full object-contain bg-gray-950"
                    ref={el => { if (el && el.srcObject !== remoteScreenPeer.stream) { el.srcObject = remoteScreenPeer.stream; el.play().catch(() => {}) } }} ><track kind="captions" /></video>
                ) : isCameraOff ? (
                  <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-zinc-800 to-zinc-900">
                    <div className="size-24 rounded-full bg-gradient-to-br from-yellow-400 to-orange-500 flex items-center justify-center text-3xl font-bold text-white shadow-lg shadow-yellow-500/20">{(displayName || 'V').charAt(0).toUpperCase()}</div></div>
                ) : <video aria-label="Видео" ref={localVideoCallbackRef} autoPlay muted playsInline className="size-full object-cover scale-x-[-1]" ><track kind="captions" /></video>}
                {(isSharing || remoteScreenPeer) && <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-yellow-500 text-[10px] font-semibold text-black shadow-lg shadow-yellow-500/30">Демонстрация{remoteScreenPeer ? ` — ${remoteScreenPeer.name.replace(' — Демонстрация', '')}` : ''}</div>}
                <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/70 via-black/30 to-transparent p-3">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-medium truncate">{remoteScreenPeer ? remoteScreenPeer.name : `${displayName} (Вы)`}</span>
                    {!remoteScreenPeer && isMuted && <div className="size-5 rounded-full bg-red-500/20 flex items-center justify-center"><MicOff className="size-2.5 text-red-400" /></div>}
                  </div>
                </div>
              </div>
              {/* Thumbnail strip: local + remote peers (excluding screen share peer shown above) */}
              <div className="shrink-0 flex gap-2 md:gap-3 overflow-x-auto no-scrollbar meeting-scroll" style={{ height: isMobile ? 90 : 130 }}>
                {/* Local thumbnail when remote screen is main */}
                {remoteScreenPeer && (
                  <div className="meeting-video-tile relative rounded-2xl overflow-hidden bg-zinc-800/80 ring-1 ring-white/[0.08] shadow-md shadow-black/20 shrink-0 aspect-video h-full">
                    {isCameraOff ? (
                      <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-zinc-800 to-zinc-900"><div className="size-10 rounded-full bg-gradient-to-br from-yellow-400 to-orange-500 flex items-center justify-center text-sm font-bold text-white">{(displayName || 'V').charAt(0).toUpperCase()}</div></div>
                    ) : <video aria-label="Видео" ref={localVideoCallbackRef} autoPlay muted playsInline className="size-full object-cover scale-x-[-1]" ><track kind="captions" /></video>}
                    <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/70 to-transparent p-1.5"><span className="text-[10px] font-medium truncate">{displayName} (Вы)</span></div>
                  </div>
                )}
                {peers.flatMap(peer => peer.id === remoteScreenPeer?.id ? [] : [(
                  <div key={peer.id} className="meeting-video-tile relative rounded-2xl overflow-hidden bg-zinc-800/80 ring-1 ring-white/[0.08] shadow-md shadow-black/20 shrink-0 aspect-video h-full">
                    {peer.stream && peer.hasVideo !== false ? <video aria-label="Видео" autoPlay playsInline className={cn('size-full', peer.isScreenShare ? 'object-contain bg-black' : 'object-cover')}
                      ref={el => { if (el && el.srcObject !== peer.stream) { el.srcObject = peer.stream; el.play().catch(() => {}) } }} ><track kind="captions" /></video>
                    : <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-zinc-800 to-zinc-900"><div className="size-10 rounded-full bg-gradient-to-br from-violet-400 to-fuchsia-500 flex items-center justify-center text-sm font-bold text-white">{peer.name.charAt(0).toUpperCase()}</div></div>}
                    <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/70 to-transparent p-1.5"><span className="text-[10px] font-medium truncate">{peer.name}</span></div>
                  </div>
                )])}
              </div>
            </div>
          ) : isSidebarLayout ? (
            /* Sidebar layout: big left + column right */
            <div className="size-full flex gap-2 md:gap-3">
              <div className="meeting-video-tile flex-1 relative rounded-2xl md:rounded-[20px] overflow-hidden bg-zinc-800/80 ring-1 ring-white/[0.08] shadow-lg shadow-black/20">
                {remoteScreenPeer ? (
                  <video aria-label="Видео" autoPlay playsInline className="size-full object-contain bg-gray-950"
                    ref={el => { if (el && el.srcObject !== remoteScreenPeer.stream) { el.srcObject = remoteScreenPeer.stream; el.play().catch(() => {}) } }} ><track kind="captions" /></video>
                ) : isCameraOff ? (
                  <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-zinc-800 to-zinc-900">
                    <div className="size-24 rounded-full bg-gradient-to-br from-yellow-400 to-orange-500 flex items-center justify-center text-3xl font-bold text-white shadow-lg shadow-yellow-500/20">{(displayName || 'V').charAt(0).toUpperCase()}</div></div>
                ) : <video aria-label="Видео" ref={localVideoCallbackRef} autoPlay muted playsInline className="size-full object-cover scale-x-[-1]" ><track kind="captions" /></video>}
                {(isSharing || remoteScreenPeer) && <div className="absolute top-3 left-3 px-2.5 py-1 rounded-full bg-yellow-500 text-[10px] font-semibold text-black shadow-lg shadow-yellow-500/30">Демонстрация</div>}
                <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/70 via-black/30 to-transparent p-3">
                  <div className="flex items-center gap-1.5">
                    <span className="text-xs font-medium truncate">{remoteScreenPeer ? remoteScreenPeer.name : `${displayName} (Вы)`}</span>
                    {!remoteScreenPeer && isMuted && <div className="size-5 rounded-full bg-red-500/20 flex items-center justify-center"><MicOff className="size-2.5 text-red-400" /></div>}
                  </div>
                </div>
              </div>
              <div className="shrink-0 flex flex-col gap-2 md:gap-3 overflow-y-auto no-scrollbar meeting-scroll" style={{ width: isMobile ? 110 : 220 }}>
                {remoteScreenPeer && (
                  <div className="meeting-video-tile relative rounded-2xl overflow-hidden bg-zinc-800/80 ring-1 ring-white/[0.08] shadow-md shadow-black/20 shrink-0 aspect-video w-full">
                    {isCameraOff ? (
                      <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-zinc-800 to-zinc-900"><div className="size-10 rounded-full bg-gradient-to-br from-yellow-400 to-orange-500 flex items-center justify-center text-sm font-bold text-white">{(displayName || 'V').charAt(0).toUpperCase()}</div></div>
                    ) : <video aria-label="Видео" ref={localVideoCallbackRef} autoPlay muted playsInline className="size-full object-cover scale-x-[-1]" ><track kind="captions" /></video>}
                    <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/70 to-transparent p-1.5"><span className="text-[10px] font-medium truncate">{displayName} (Вы)</span></div>
                  </div>
                )}
                {peers.flatMap(peer => peer.id === remoteScreenPeer?.id ? [] : [(
                  <div key={peer.id} className="meeting-video-tile relative rounded-2xl overflow-hidden bg-zinc-800/80 ring-1 ring-white/[0.08] shadow-md shadow-black/20 shrink-0 aspect-video w-full">
                    {peer.stream && peer.hasVideo !== false ? <video aria-label="Видео" autoPlay playsInline className={cn('size-full', peer.isScreenShare ? 'object-contain bg-black' : 'object-cover')}
                      ref={el => { if (el && el.srcObject !== peer.stream) { el.srcObject = peer.stream; el.play().catch(() => {}) } }} ><track kind="captions" /></video>
                    : <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-zinc-800 to-zinc-900"><div className="size-10 rounded-full bg-gradient-to-br from-violet-400 to-fuchsia-500 flex items-center justify-center text-sm font-bold text-white">{peer.name.charAt(0).toUpperCase()}</div></div>}
                    <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/70 to-transparent p-1.5"><span className="text-[10px] font-medium truncate">{peer.name}</span></div>
                  </div>
                )])}
              </div>
            </div>
          ) : (
            /* Grid layout (auto or forced grid) */
            <div className="size-full grid gap-2 md:gap-3" style={{
              gridTemplateColumns: `repeat(${gridCols}, 1fr)`,
              gridAutoRows: isMobile && totalVideos > 2 ? 'minmax(0, 1fr)' : '1fr',
            }}>
              {/* Local */}
              <div className={cn('meeting-video-tile relative rounded-2xl md:rounded-[20px] overflow-hidden bg-zinc-800/80 ring-1 ring-white/[0.08] shadow-lg shadow-black/20',
                isMobile && totalVideos === 1 && 'max-h-[70vh]')}>
                {isCameraOff ? (
                  <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-zinc-800 to-zinc-900">
                    <div className="size-16 md:w-20 md:h-20 rounded-full bg-gradient-to-br from-yellow-400 to-orange-500 flex items-center justify-center text-xl md:text-2xl font-bold text-white shadow-lg shadow-yellow-500/20">{(displayName || 'V').charAt(0).toUpperCase()}</div></div>
                ) : <video aria-label="Видео" ref={localVideoCallbackRef} autoPlay muted playsInline className="size-full object-cover scale-x-[-1]" ><track kind="captions" /></video>}
                {isSharing && <div className="absolute top-2.5 left-2.5 md:top-3 md:left-3 px-2.5 py-1 rounded-full bg-yellow-500 text-[10px] md:text-xs font-semibold text-black shadow-lg shadow-yellow-500/30">Демонстрация</div>}
                <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/70 via-black/30 to-transparent p-2.5 md:p-3">
                  <div className="flex items-center gap-1.5">
                    <span className="text-[11px] md:text-xs font-medium truncate">{isMobile ? displayName.split(' ')[0] : displayName} (Вы)</span>
                    {isMuted && <div className="size-5 rounded-full bg-red-500/20 flex items-center justify-center"><MicOff className="size-2.5 text-red-400" /></div>}
                  </div>
                </div>
              </div>
              {/* Remote */}
              {peers.map(peer => (
                <div key={peer.id} className={cn('meeting-video-tile relative rounded-2xl md:rounded-[20px] overflow-hidden bg-zinc-800/80 ring-1 ring-white/[0.08] shadow-lg shadow-black/20',
                  peer.isScreenShare && 'col-span-full')}>
                  {peer.stream && peer.hasVideo !== false ? <video aria-label="Видео" autoPlay playsInline className={cn('size-full', peer.isScreenShare ? 'object-contain bg-black' : 'object-cover')}
                    ref={el => { if (el && el.srcObject !== peer.stream) { el.srcObject = peer.stream; el.play().catch(() => {}) } }} ><track kind="captions" /></video>
                  : <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-zinc-800 to-zinc-900"><div className="size-16 md:w-20 md:h-20 rounded-full bg-gradient-to-br from-violet-400 to-fuchsia-500 flex items-center justify-center text-xl md:text-2xl font-bold text-white shadow-lg shadow-violet-500/20">{peer.name.charAt(0).toUpperCase()}</div></div>}
                  {peer.isScreenShare && <div className="absolute top-2.5 left-2.5 px-2.5 py-1 rounded-full bg-yellow-500 text-[10px] font-semibold text-black">Демонстрация</div>}
                  <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/70 via-black/30 to-transparent p-2.5 md:p-3"><span className="text-[11px] md:text-xs font-medium truncate">{peer.name}</span></div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Chat/Participants sidebar — overlay on mobile, floating card on desktop */}
        {(showChat || showParticipants) && !showCopilot && (
          <div ref={mobilePanelRef} className={cn(
            'flex flex-col shrink-0 animate-in slide-in-from-right duration-200',
            isMobile
              ? 'fixed inset-0 z-40 w-full bg-zinc-900/95 backdrop-blur-2xl safe-area-inset safe-area-bottom'
              : 'w-80 my-2 mr-2 rounded-2xl bg-zinc-900/80 backdrop-blur-2xl ring-1 ring-white/[0.08] shadow-2xl shadow-black/40 overflow-hidden'
          )}>
            {isMobile && <div className="swipe-handle" />}
            <div className="flex border-b border-white/[0.06]">
              <button type="button" onClick={() => { setShowChat(true); setShowParticipants(false) }}
                className={cn('flex-1 py-3.5 text-xs font-medium flex flex-col items-center gap-1 transition-colors', showChat ? 'text-white border-b-2 border-yellow-400' : 'text-white/40 hover:text-white/70')}>
                <MessageSquare className="size-4" />Чат</button>
              <button type="button" onClick={() => { setShowParticipants(true); setShowChat(false) }}
                className={cn('flex-1 py-3.5 text-xs font-medium flex flex-col items-center gap-1 transition-colors', showParticipants ? 'text-white border-b-2 border-yellow-400' : 'text-white/40 hover:text-white/70')}>
                <Users className="size-4" />Участники ({allParticipants.length})</button>
              {isMobile && (
                <button type="button" onClick={() => { setShowChat(false); setShowParticipants(false) }}
                  className="px-4 py-3 min-h-[44px] text-white/40 hover:text-white/80 transition-colors"><X className="size-5" /></button>
              )}
            </div>
            {showChat && <MeetingChat messages={chatMessages} input={chatInput} onInputChange={setChatInput} onSend={sendChat} onSendFile={sendFileChat} />}
            {showParticipants && (
              <div className="flex-1 overflow-y-auto p-4 space-y-1.5 meeting-scroll">
                {/* Copy meeting link */}
                <button type="button"
                  onClick={() => {
                    navigator.clipboard.writeText(`${window.location.origin}/meeting/${roomId}`)
                    setLinkCopied(true)
                    setTimeout(() => setLinkCopied(false), 2000)
                  }}
                  className="w-full flex items-center gap-3 p-3 md:p-2.5 rounded-2xl bg-white/[0.06] hover:bg-white/[0.1] transition-colors mb-3 ring-1 ring-white/[0.06]"
                >
                  <div className="size-10 md:w-9 md:h-9 rounded-xl bg-white/[0.08] flex items-center justify-center shrink-0">
                    {linkCopied ? <Check className="size-4 text-emerald-400" /> : <Link2 className="size-4 text-white/70" />}
                  </div>
                  <span className={cn('text-sm md:text-xs font-medium truncate', linkCopied ? 'text-emerald-400' : 'text-white/70')}>
                    {linkCopied ? 'Ссылка скопирована!' : 'Скопировать ссылку'}
                  </span>
                </button>
                <div className="border-b border-white/[0.06] mb-2" />
                <p className="text-[10px] uppercase tracking-widest text-white/30 font-semibold px-1 pb-1">В звонке</p>
                {allParticipants.map((p, i) => (
                  <div key={p.id} className="flex items-center gap-3 p-2.5 md:p-2 rounded-xl hover:bg-white/[0.04] transition-colors">
                    <div className={cn('size-9 md:w-8 md:h-8 rounded-full flex items-center justify-center text-sm md:text-xs font-bold shrink-0 text-white shadow-md',
                      i === 0 ? 'bg-gradient-to-br from-yellow-400 to-orange-500 shadow-yellow-500/20' : 'bg-gradient-to-br from-violet-400 to-fuchsia-500 shadow-violet-500/20')}>
                      {p.name.charAt(0).toUpperCase()}
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className="text-sm md:text-xs font-medium truncate">{p.name} {p.isLocal && <span className="text-white/30">(Вы)</span>}</p>
                    </div>
                    <div className="size-2 rounded-full bg-emerald-400 shrink-0" />
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Copilot */}
        {showCopilot && (
          <CopilotPanel onClose={() => setShowCopilot(false)} transcriptEntries={transcriptEntries}
            onSyncInsights={(insights) => broadcastCopilot('insights', insights)}
            onSyncMindmap={(data) => broadcastCopilot('mindmap', data)}
            initialChat={storedData?.copilotChat as ChatMsg[] | undefined}
            initialInsights={storedData?.copilotInsights as Insight[] | undefined}
            initialMindmap={storedData?.copilotMindmap as MindMapData | null | undefined}
            onPersist={(data) => roomId && saveMeetingData(roomId, data)}
            isMobile={isMobile} />
        )}

        {/* Whiteboard */}
        {showWhiteboard && (
          <WhiteboardPanel
            ref={whiteboardRef}
            onClose={() => setShowWhiteboard(false)}
            onBroadcast={broadcastWhiteboard}
            onShareBoard={handleShareBoard}
            isMobile={isMobile}
          />
        )}
      </div>

      {/* Floating Toolbar */}
      <div className="shrink-0 pb-3 md:pb-5 pt-1 px-2 md:px-4 safe-area-bottom flex justify-center">
        <div className="meeting-toolbar meeting-toolbar-landscape flex items-center gap-1 md:gap-1.5 px-2 md:px-3 py-2 md:py-2.5 rounded-2xl md:rounded-[20px] bg-zinc-900/70 backdrop-blur-2xl border border-white/[0.08] shadow-2xl shadow-black/40">
          <ToolbarBtn onClick={toggleMute} active={!isMuted} danger={isMuted} compact={isMobile}
            icon={isMuted ? <MicOff className={cn(isMobile ? 'size-4' : 'size-[18px]')} /> : <Mic className={cn(isMobile ? 'size-4' : 'size-[18px]')} />} label="Микрофон" />
          <ToolbarBtn onClick={toggleCamera} active={!isCameraOff} danger={isCameraOff} compact={isMobile}
            icon={isCameraOff ? <VideoOff className={cn(isMobile ? 'size-4' : 'size-[18px]')} /> : <Video className={cn(isMobile ? 'size-4' : 'size-[18px]')} />} label="Камера" />
          {!isMobile && (
            <>
              <ToolbarBtn onClick={toggleScreenShare} active={isSharing} accent={isSharing}
                icon={isSharing ? <MonitorOff className="size-[18px]" /> : <MonitorUp className="size-[18px]" />} label="Экран" />
            </>
          )}

          <div className="w-px h-6 md:h-7 bg-white/[0.08] mx-0.5 md:mx-1 shrink-0" />

          <ToolbarBtn onClick={() => { setShowChat(!showChat); setShowParticipants(false); setShowCopilot(false); if (!showChat) setUnreadChat(0) }}
            active={showChat} compact={isMobile} badge={unreadChat} icon={<MessageSquare className={cn(isMobile ? 'size-4' : 'size-[18px]')} />} label="Чат" />
          {!isMobile && (
            <ToolbarBtn onClick={() => { setShowParticipants(!showParticipants); setShowChat(false); setShowCopilot(false) }}
              active={showParticipants} icon={<Users className="size-[18px]" />} label="Участники" />
          )}
          <ToolbarBtn onClick={() => { setShowCopilot(!showCopilot); setShowChat(false); setShowParticipants(false); setShowWhiteboard(false) }}
            active={showCopilot} accent={showCopilot} compact={isMobile} icon={<Bot className={cn(isMobile ? 'size-5' : 'size-[22px]')} strokeWidth={2.5} />} label="Copilot" />
          <ToolbarBtn onClick={() => { setShowWhiteboard(!showWhiteboard); setShowChat(false); setShowParticipants(false); setShowCopilot(false) }}
            active={showWhiteboard} accent={showWhiteboard} compact={isMobile}
            icon={<PencilRuler className={cn(isMobile ? 'size-4' : 'size-[18px]')} />} label="Доска" />

          {!isMobile && (
            <>
              <div className="w-px h-7 bg-white/[0.08] mx-1 shrink-0" />
              <ToolbarBtn onClick={isRecording ? stopRecording : startRecording}
                active={isRecording} danger={isRecording}
                icon={isRecording ? <Download className="size-[18px]" /> : <Circle className="size-[18px]" />}
                label={isRecording ? 'Остановить запись' : 'Запись'} />
            </>
          )}

          {/* Mobile overflow menu */}
          {isMobile && (
            <div className="relative">
              <ToolbarBtn onClick={() => setShowMobileMore(m => !m)} active={showMobileMore} compact
                icon={<MoreVertical className="size-4" />} label="Ещё" />
              {showMobileMore && createPortal(
                <>
                  <button type="button" className="fixed inset-0 z-[9998]" aria-label="Close menu" onClick={() => setShowMobileMore(false)} />
                  <div className="fixed z-[9999] bottom-[80px] right-3 bg-zinc-800/95 backdrop-blur-xl border border-white/10 rounded-2xl p-2 min-w-[200px] shadow-2xl shadow-black/40 safe-area-bottom space-y-1">
                    <button type="button" onClick={() => { setShowParticipants(!showParticipants); setShowChat(false); setShowCopilot(false); setShowWhiteboard(false); setShowMobileMore(false) }}
                      className={cn('w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-colors', showParticipants ? 'text-white bg-white/[0.1]' : 'text-white/70 hover:bg-white/[0.06]')}>
                      <Users className="size-4" />Участники
                    </button>
                    <button type="button" onClick={() => { setShowWhiteboard(!showWhiteboard); setShowChat(false); setShowParticipants(false); setShowCopilot(false); setShowMobileMore(false) }}
                      className={cn('w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-colors', showWhiteboard ? 'text-white bg-white/[0.1]' : 'text-white/70 hover:bg-white/[0.06]')}>
                      <PencilRuler className="size-4" />Доска
                    </button>
                    <button type="button" onClick={() => { isRecording ? stopRecording() : startRecording(); setShowMobileMore(false) }}
                      className={cn('w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm transition-colors', isRecording ? 'text-red-400 bg-red-500/10' : 'text-white/70 hover:bg-white/[0.06]')}>
                      {isRecording ? <Download className="size-4" /> : <Circle className="size-4" />}
                      {isRecording ? 'Остановить запись' : 'Запись'}
                    </button>
                  </div>
                </>,
                document.body
              )}
            </div>
          )}

          {/* Connection quality moved to header dot */}

          <button type="button" onClick={handleLeave}
            className={cn('flex items-center gap-1.5 md:gap-2 rounded-xl md:rounded-2xl bg-red-500 hover:bg-red-400 text-white active:scale-95 shrink-0 transition-all font-semibold shadow-lg shadow-red-500/25',
              isMobile ? 'h-10 px-3' : 'h-10 px-4')}>
            <Phone className={cn(isMobile ? 'size-4' : 'size-[18px]', 'rotate-[135deg]')} />
            <span className="hidden sm:inline text-xs font-semibold">Выйти</span>
          </button>
        </div>
      </div>

      {/* Layout menu — rendered via portal to escape stacking context */}
      {showLayoutMenu && layoutMenuPos && createPortal(
        <>
          <button type="button" className="fixed inset-0 z-[9998]" aria-label="Close menu" onClick={() => setShowLayoutMenu(false)} />
          <div className="fixed z-[9999] bg-zinc-800/95 backdrop-blur-xl border border-white/10 rounded-xl p-1.5 min-w-[160px] shadow-2xl shadow-black/40 animate-in fade-in slide-in-from-top-2 duration-150"
            style={{ top: layoutMenuPos.top, right: layoutMenuPos.right }}>
            {([['auto', 'Авто', GalleryHorizontalEnd], ['grid', 'Сетка', LayoutGrid], ['spotlight', 'Спотлайт', Focus], ['sidebar', 'Боковая', PanelRight]] as const).map(([mode, label, Icon]) => (
              <button type="button" key={mode} onClick={() => { setLayoutMode(mode as any); setShowLayoutMenu(false) }}
                className={cn('w-full flex items-center gap-2.5 px-3 py-2 rounded-lg text-xs font-medium transition-colors', layoutMode === mode ? 'bg-white/10 text-white' : 'text-white/60 hover:bg-white/5 hover:text-white/80')}>
                <Icon className="size-4" />{label}
              </button>
            ))}
          </div>
        </>,
        document.body
      )}
    </div>
  )
}

/* ─── ToolbarBtn ────────────────────────────────────────── */

function ToolbarBtn({ icon, active, danger, accent, label, onClick, badge, compact }: {
  icon: React.ReactNode; active?: boolean; danger?: boolean; accent?: boolean
  label?: string; onClick: () => void; badge?: number; compact?: boolean
}) {
  return (
    <div className="relative group shrink-0">
      <button type="button" onClick={onClick} className={cn(
        'rounded-xl md:rounded-[14px] flex items-center justify-center transition-all duration-150 active:scale-90',
        compact ? 'size-10' : 'size-10',
        !danger && !accent && (active ? 'bg-white/[0.12] text-white' : 'text-white/50 hover:bg-white/[0.07] hover:text-white/80'),
        danger && 'bg-red-500/20 text-red-400 ring-1 ring-red-500/25',
        accent && 'bg-yellow-500/15 text-yellow-400 ring-1 ring-yellow-500/20',
      )}>
        {icon}
        {badge !== undefined && badge > 0 && (
          <div className="absolute -top-0.5 -right-0.5 min-w-[18px] h-[18px] px-1 rounded-full bg-yellow-500 text-[9px] font-bold flex items-center justify-center text-black shadow-lg shadow-yellow-500/30">{badge > 99 ? '99+' : badge}</div>
        )}
      </button>
      {label && <div className="absolute bottom-full left-1/2 -translate-x-1/2 mb-2.5 hidden md:group-hover:block pointer-events-none">
        <div className="bg-zinc-800/95 backdrop-blur-xl text-white/80 text-[10px] px-2.5 py-1 rounded-lg whitespace-nowrap border border-white/[0.08] shadow-xl shadow-black/30">{label}</div></div>}
    </div>
  )
}
