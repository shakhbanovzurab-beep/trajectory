import { useEffect, useRef } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowLeft, Home } from 'lucide-react'
import { Button } from '@/src/components/ui/button'
import { useAppStore } from '@/src/lib/store'

interface Particle {
  hx: number
  hy: number
  x: number
  y: number
  vx: number
  vy: number
}

interface Pointer {
  x: number
  y: number
  active: boolean
}

const REPEL_RADIUS = 110
const SETTLE = 0.05
const FRICTION = 0.85

function readColor(): string {
  const fg = getComputedStyle(document.documentElement).getPropertyValue('--foreground')
  return fg ? `hsl(${fg.trim()})` : '#111'
}

function buildParticles(ctx: CanvasRenderingContext2D, w: number, h: number): Particle[] {
  const fontSize = Math.min(w / 2.3, h * 0.86)
  ctx.clearRect(0, 0, w, h)
  ctx.fillStyle = '#fff'
  ctx.font = `900 ${fontSize}px Inter, system-ui, sans-serif`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.fillText('404', w / 2, h / 2)
  const data = ctx.getImageData(0, 0, w, h).data
  ctx.clearRect(0, 0, w, h)
  const gap = Math.max(7, Math.round(w / 230))
  const particles: Particle[] = []
  for (let y = 0; y < h; y += gap) {
    for (let x = 0; x < w; x += gap) {
      if (data[(y * w + x) * 4 + 3] > 128) {
        particles.push({
          hx: x, hy: y,
          x: Math.random() * w, y: Math.random() * h,
          vx: 0, vy: 0,
        })
      }
    }
  }
  return particles
}

function stepParticle(p: Particle, pointer: Pointer, repel: number) {
  if (pointer.active) {
    const dx = p.x - pointer.x
    const dy = p.y - pointer.y
    const dist = Math.hypot(dx, dy)
    if (dist < repel && dist > 0) {
      const push = (1 - dist / repel) * 5
      p.vx += (dx / dist) * push
      p.vy += (dy / dist) * push
    }
  }
  p.vx = (p.vx + (p.hx - p.x) * SETTLE) * FRICTION
  p.vy = (p.vy + (p.hy - p.y) * SETTLE) * FRICTION
  p.x += p.vx
  p.y += p.vy
}

function burst(particles: Particle[], pointer: Pointer) {
  for (const p of particles) {
    const dx = p.x - pointer.x
    const dy = p.y - pointer.y
    const dist = Math.hypot(dx, dy) || 1
    const power = Math.max(0, 1 - dist / 480) * 24
    p.vx += (dx / dist) * power
    p.vy += (dy / dist) * power
  }
}

function useParticleField(canvasRef: React.RefObject<HTMLCanvasElement>, theme: string) {
  useEffect(() => {
    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return

    const dpr = Math.min(window.devicePixelRatio || 1, 1.5)
    const pointer: Pointer = { x: -9999, y: -9999, active: false }
    let particles: Particle[] = []
    let raf = 0
    let resizeTimer = 0
    let color = readColor()
    const dot = Math.max(2, Math.round(2 * dpr))

    const rebuild = () => {
      canvas.width = Math.round(canvas.clientWidth * dpr)
      canvas.height = Math.round(canvas.clientHeight * dpr)
      color = readColor()
      particles = buildParticles(ctx, canvas.width, canvas.height)
    }
    const onResize = () => {
      window.clearTimeout(resizeTimer)
      resizeTimer = window.setTimeout(rebuild, 150)
    }

    const toLocal = (cx: number, cy: number) => {
      const r = canvas.getBoundingClientRect()
      pointer.x = (cx - r.left) * dpr
      pointer.y = (cy - r.top) * dpr
    }
    const onMove = (e: PointerEvent) => { toLocal(e.clientX, e.clientY); pointer.active = true }
    const onLeave = () => { pointer.active = false }
    const onDown = (e: PointerEvent) => { toLocal(e.clientX, e.clientY); burst(particles, pointer) }

    const repel = REPEL_RADIUS * dpr
    const render = () => {
      ctx.clearRect(0, 0, canvas.width, canvas.height)
      ctx.fillStyle = color
      for (const p of particles) {
        stepParticle(p, pointer, repel)
        ctx.fillRect(p.x - dot / 2, p.y - dot / 2, dot, dot)
      }
      raf = requestAnimationFrame(render)
    }

    rebuild()
    render()
    window.addEventListener('resize', onResize)
    window.addEventListener('pointermove', onMove)
    window.addEventListener('pointerdown', onDown)
    window.addEventListener('pointerleave', onLeave)
    return () => {
      cancelAnimationFrame(raf)
      window.clearTimeout(resizeTimer)
      window.removeEventListener('resize', onResize)
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('pointerdown', onDown)
      window.removeEventListener('pointerleave', onLeave)
    }
  }, [canvasRef, theme])
}

export default function NotFound() {
  const navigate = useNavigate()
  const { theme } = useAppStore()
  const canvasRef = useRef<HTMLCanvasElement>(null)
  useParticleField(canvasRef, theme)

  return (
    <div className="flex min-h-screen flex-col bg-background text-foreground">
      <div className="relative min-h-[34vh] flex-1">
        <canvas ref={canvasRef} className="absolute inset-0 h-full w-full" aria-hidden="true" />
      </div>
      <div className="flex flex-col items-center px-6 pb-[12vh] text-center">
        <p className="mb-3 font-mono text-xs uppercase tracking-[0.3em] text-muted-foreground">
          Ошибка 404
        </p>
        <h1 className="mb-3 text-2xl font-bold tracking-tight sm:text-3xl">
          Вы сошли с траектории
        </h1>
        <p className="mb-7 max-w-md text-sm text-muted-foreground">
          Такой страницы не существует или она была перемещена.
          Но любую траекторию можно построить заново.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Button asChild size="lg">
            <Link to="/"><Home className="mr-1.5 h-4 w-4" /> На главную</Link>
          </Button>
          <Button variant="outline" size="lg" onClick={() => navigate(-1)}>
            <ArrowLeft className="mr-1.5 h-4 w-4" /> Назад
          </Button>
        </div>
      </div>
    </div>
  )
}
