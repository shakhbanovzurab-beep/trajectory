import { useCallback, useEffect, useLayoutEffect, useReducer, useRef } from 'react'
import { Button } from '@/src/components/ui/button'
import QuestionPrompt from '@/src/components/learn/shared/QuestionPrompt'
import VerdictBanner from '@/src/components/learn/shared/VerdictBanner'
import { learnApi, type QuizCheckResult } from '@/src/lib/learnApi'
import type { LearnStep } from '@/src/lib/learnApi'
import { cn } from '@/src/lib/utils'
import { Check, X } from 'lucide-react'
import { toast } from 'sonner'

interface Item { id: string; text: string }
interface Link { left: string; right: string }

interface State {
  links: Link[]
  pending: string | null
  submitting: boolean
  result: QuizCheckResult | null
  recalc: number
}

type Action =
  | { type: 'click-left'; id: string }
  | { type: 'click-right'; id: string }
  | { type: 'reset' }
  | { type: 'submitting'; value: boolean }
  | { type: 'result'; value: QuizCheckResult }
  | { type: 'recalc' }

const _initial: State = {
  links: [], pending: null, submitting: false, result: null, recalc: 0,
}

function _withoutLink(links: Link[], side: 'left' | 'right', id: string): Link[] {
  return links.filter((l) => (side === 'left' ? l.left : l.right) !== id)
}

function _reduce(state: State, action: Action): State {
  if (state.result?.passed &&
      action.type !== 'recalc' && action.type !== 'reset') return state
  switch (action.type) {
    case 'click-left': {
      if (state.pending === action.id) {
        return { ...state, pending: null }
      }
      const existing = state.links.find((l) => l.left === action.id)
      if (existing && !state.pending) {
        return { ...state, links: _withoutLink(state.links, 'left', action.id) }
      }
      return { ...state, pending: action.id }
    }
    case 'click-right': {
      if (!state.pending) {
        const existing = state.links.find((l) => l.right === action.id)
        if (existing) return { ...state, links: _withoutLink(state.links, 'right', action.id) }
        return state
      }
      const cleaned = _withoutLink(
        _withoutLink(state.links, 'left', state.pending),
        'right', action.id,
      )
      return {
        ...state,
        links: [...cleaned, { left: state.pending, right: action.id }],
        pending: null,
        result: null,
      }
    }
    case 'reset': return _initial
    case 'submitting': return { ...state, submitting: action.value }
    case 'result': return { ...state, submitting: false, result: action.value }
    case 'recalc': return { ...state, recalc: state.recalc + 1 }
  }
}

function _parseItems(content: Record<string, unknown>, key: 'left' | 'right'): Item[] {
  const raw = content[key]
  if (!Array.isArray(raw)) return []
  return raw
    .filter((i): i is Item =>
      typeof i === 'object' && i !== null &&
      typeof (i as Item).id === 'string' &&
      typeof (i as Item).text === 'string')
    .map((i) => ({ id: i.id, text: i.text }))
}

interface LineCoord {
  x1: number; y1: number; x2: number; y2: number
  tone: 'idle' | 'correct' | 'wrong'
  key: string
}

function _verdictFor(
  link: Link, result: QuizCheckResult | null,
): 'idle' | 'correct' | 'wrong' {
  if (!result) return 'idle'
  const v = result.options.find((o) => o.id === `${link.left}__${link.right}`)
  if (!v) return 'idle'
  if (v.state === 'correct-selected') return 'correct'
  if (v.state === 'wrong-selected') return 'wrong'
  return 'idle'
}

function _tone(tone: 'idle' | 'correct' | 'wrong'): string {
  if (tone === 'correct') return '#10b981'
  if (tone === 'wrong') return '#ef4444'
  return '#3b82f6'
}

function _nodeCenter(
  node: HTMLElement, host: HTMLElement,
): { x: number; y: number } {
  const r = node.getBoundingClientRect()
  const h = host.getBoundingClientRect()
  return { x: r.left + r.width / 2 - h.left, y: r.top + r.height / 2 - h.top }
}

export default function MatchPairs({
  step, onComplete,
}: { step: LearnStep; onComplete: () => void }) {
  const [state, dispatch] = useReducer(_reduce, _initial)
  const hostRef = useRef<HTMLDivElement>(null)
  const leftRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const rightRefs = useRef<Record<string, HTMLButtonElement | null>>({})
  const [lines, setLines] = useReducer(
    (_: LineCoord[], next: LineCoord[]) => next, [] as LineCoord[],
  )

  const left = _parseItems(step.content, 'left')
  const right = _parseItems(step.content, 'right')
  const prompt = typeof step.content.prompt === 'string' ? step.content.prompt : ''
  const alreadyDone = step.progress?.state === 'completed'

  const computeLines = useCallback(() => {
    if (!hostRef.current) return
    const host = hostRef.current
    const computed: LineCoord[] = state.links.map((link) => {
      const l = leftRefs.current[link.left]
      const r = rightRefs.current[link.right]
      if (!l || !r) {
        return { x1: 0, y1: 0, x2: 0, y2: 0, tone: 'idle',
          key: `${link.left}__${link.right}` }
      }
      const a = _nodeCenter(l, host)
      const b = _nodeCenter(r, host)
      return {
        x1: a.x, y1: a.y, x2: b.x, y2: b.y,
        tone: _verdictFor(link, state.result),
        key: `${link.left}__${link.right}`,
      }
    })
    setLines(computed)
  }, [state.links, state.result])

  useLayoutEffect(() => { computeLines() }, [computeLines, state.recalc])
  useEffect(() => {
    const onResize = () => dispatch({ type: 'recalc' })
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [])

  const submit = async () => {
    if (state.links.length === 0) return
    dispatch({ type: 'submitting', value: true })
    try {
      const r = await learnApi.checkQuiz(step.id, { links: state.links })
      dispatch({ type: 'result', value: r })
      if (r.passed) {
        if (r.xp_gain > 0) toast.success(`+${r.xp_gain} XP`)
        onComplete()
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'Ошибка')
      dispatch({ type: 'submitting', value: false })
    }
  }

  const leftStatus = (id: string): 'idle' | 'active' | 'linked' => {
    if (state.pending === id) return 'active'
    if (state.links.some((l) => l.left === id)) return 'linked'
    return 'idle'
  }
  const rightStatus = (id: string): 'idle' | 'linked' => {
    return state.links.some((l) => l.right === id) ? 'linked' : 'idle'
  }

  return (
    <div className="space-y-5">
      <QuestionPrompt markdown={prompt} />
      <div
        ref={hostRef}
        className="relative grid grid-cols-[1fr_auto_1fr] gap-x-10 gap-y-4 items-stretch"
      >
        <svg
          className="absolute inset-0 w-full h-full pointer-events-none"
          style={{ zIndex: 1 }}
        >
          {lines.map((ln) => (
            <path
              key={ln.key}
              d={`M ${ln.x1} ${ln.y1} C ${(ln.x1+ln.x2)/2} ${ln.y1}, ${(ln.x1+ln.x2)/2} ${ln.y2}, ${ln.x2} ${ln.y2}`}
              stroke={_tone(ln.tone)}
              strokeWidth={2.5}
              fill="none"
            />
          ))}
        </svg>
        <div className="col-start-1 space-y-3 relative" style={{ zIndex: 2 }}>
          {left.map((item) => (
            <MatchCard
              key={item.id}
              item={item}
              side="left"
              status={leftStatus(item.id)}
              disabled={alreadyDone || state.result?.passed}
              onClick={() => dispatch({ type: 'click-left', id: item.id })}
              buttonRef={(el) => { leftRefs.current[item.id] = el }}
            />
          ))}
        </div>
        <div className="col-start-3 space-y-3 relative" style={{ zIndex: 2 }}>
          {right.map((item) => (
            <MatchCard
              key={item.id}
              item={item}
              side="right"
              status={rightStatus(item.id)}
              disabled={alreadyDone || state.result?.passed}
              onClick={() => dispatch({ type: 'click-right', id: item.id })}
              buttonRef={(el) => { rightRefs.current[item.id] = el }}
            />
          ))}
        </div>
      </div>
      <VerdictBanner
        passed={state.result?.passed ?? null}
        message={state.result?.banner ?? null}
        xpGain={state.result?.xp_gain}
      />
      <div className="flex justify-end gap-2">
        {state.links.length > 0 && !state.result?.passed && (
          <Button variant="ghost" onClick={() => dispatch({ type: 'reset' })}>
            Очистить
          </Button>
        )}
        <Button
          onClick={submit}
          disabled={state.links.length === 0 || state.submitting ||
            alreadyDone || state.result?.passed}
        >
          {alreadyDone ? 'Уже сдано'
            : state.submitting ? 'Проверяем…' : 'Проверить'}
        </Button>
      </div>
    </div>
  )
}

function MatchCard({
  item, side, status, disabled, onClick, buttonRef,
}: {
  item: Item
  side: 'left' | 'right'
  status: 'idle' | 'active' | 'linked'
  disabled?: boolean
  onClick: () => void
  buttonRef: (el: HTMLButtonElement | null) => void
}) {
  return (
    <div
      className={cn(
        'rounded-xl border-2 px-4 py-3 flex items-center gap-3 bg-card',
        status === 'active' ? 'border-primary' : 'border-border',
        side === 'right' && 'flex-row-reverse',
      )}
    >
      <span className="flex-1 text-[15px]">{item.text}</span>
      <button
        ref={buttonRef}
        type="button"
        onClick={disabled ? undefined : onClick}
        disabled={disabled}
        className={cn(
          'w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors',
          status === 'linked'
            ? 'bg-emerald-500 border-emerald-500 text-white'
            : status === 'active'
              ? 'border-primary bg-primary/30'
              : 'border-muted-foreground/50 bg-background hover:border-foreground',
        )}
      >
        {status === 'linked' && <Check className="w-3 h-3" />}
        {status === 'active' && <X className="w-3 h-3 text-primary" />}
      </button>
    </div>
  )
}
