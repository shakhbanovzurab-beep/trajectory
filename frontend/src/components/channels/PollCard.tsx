import { useState, useEffect, useCallback } from 'react'
import { BarChart3, Check } from 'lucide-react'
import { cn } from '@/src/lib/utils'
import { api } from '@/src/lib/api'
import { useAppStore } from '@/src/lib/store'

const POLL_PREFIX = '__POLL__'

export interface PollData {
  question: string
  options: string[]
  multiple: boolean
  quiz: boolean
  correctIndex?: number
}

export function encodePoll(data: PollData): string {
  return POLL_PREFIX + JSON.stringify(data)
}

export function decodePoll(text: string): PollData | null {
  if (!text.startsWith(POLL_PREFIX)) return null
  try {
    return JSON.parse(text.slice(POLL_PREFIX.length)) as PollData
  } catch {
    return null
  }
}

function pluralVoters(n: number, ru: boolean): string {
  if (!ru) return n === 1 ? '1 vote' : `${n} votes`
  const mod10 = n % 10
  const mod100 = n % 100
  if (mod10 === 1 && mod100 !== 11) return `${n} голос`
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return `${n} голоса`
  return `${n} голосов`
}

interface Props {
  data: PollData
  messageId: number
  isOwn: boolean
}

export default function PollCard({ data, messageId, isOwn }: Props) {
  const { language } = useAppStore()
  const ru = language === 'ru'
  const [state, setState] = useState({
    selected: [] as number[],
    voted: false,
    results: {} as Record<number, number>,
    total: 0,
    loaded: false,
  })
  const { selected, voted, results, total, loaded } = state

  useEffect(() => {
    if (messageId < 0 || loaded) return
    api.getPollResults(messageId).then((res) => {
      setState({
        selected: res.myVotes,
        voted: res.myVotes.length > 0,
        results: res.votes,
        total: res.total,
        loaded: true,
      })
    }).catch(() => setState(s => ({ ...s, loaded: true })))
  }, [messageId, loaded])

  useEffect(() => {
    const handler = (e: Event) => {
      const detail = (e as CustomEvent).detail
      if (detail?.messageId === messageId) {
        setState({ selected: [], voted: false, results: {}, total: 0, loaded: false })
      }
    }
    window.addEventListener('poll-retracted', handler)
    return () => window.removeEventListener('poll-retracted', handler)
  }, [messageId])

  const handleSelect = useCallback((idx: number) => {
    if (voted) return
    if (data.multiple) {
      setState(s => ({
        ...s,
        selected: s.selected.includes(idx)
          ? s.selected.filter(i => i !== idx)
          : [...s.selected, idx],
      }))
    } else {
      submitVote([idx])
    }
  }, [voted, data.multiple])

  const submitVote = useCallback((indexes: number[]) => {
    setState(s => {
      const optimisticResults = { ...s.results }
      for (const idx of indexes) {
        optimisticResults[idx] = (optimisticResults[idx] || 0) + 1
      }
      const optimisticTotal = s.total + 1
      return { ...s, voted: true, selected: indexes, results: optimisticResults, total: optimisticTotal }
    })
    api.votePoll(messageId, indexes).then((res) => {
      setState(s => ({ ...s, results: res.votes, total: res.total, selected: res.myVotes }))
    }).catch(() => {})
  }, [messageId])

  return (
    <div className="rounded-xl overflow-hidden border border-border bg-card w-[280px]">
      <div className="px-3.5 pt-3 pb-2.5 space-y-2.5">
        <div className="flex items-start gap-2">
          <div className="rounded-lg p-1.5 shrink-0 mt-0.5 bg-violet-500/10">
            <BarChart3 className="w-3.5 h-3.5 text-violet-500" />
          </div>
          <p className="text-sm font-semibold leading-tight text-card-foreground">{data.question}</p>
        </div>

        <div className="space-y-1.5">
          {data.options.map((opt, idx) => {
            const count = results[idx] || 0
            const pct = total > 0 ? Math.round((count / total) * 100) : 0
            const isCorrect = data.quiz && voted && data.correctIndex === idx
            const isWrong = data.quiz && voted && selected.includes(idx) && data.correctIndex !== idx
            const isSelected = selected.includes(idx)

            return (
              <button
                key={`poll-${messageId}-${opt}`}
                onClick={() => handleSelect(idx)}
                disabled={voted}
                className={cn(
                  "w-full text-left rounded-lg px-3 py-2 text-sm relative overflow-hidden transition-colors",
                  !voted && "hover:bg-muted/60 border border-border",
                  voted && "border",
                  isCorrect && "border-green-500/50 bg-green-500/5",
                  isWrong && "border-red-500/50 bg-red-500/5",
                  voted && !isCorrect && !isWrong && "border-border",
                )}
              >
                {voted && (
                  <div
                    className={cn(
                      "absolute inset-y-0 left-0 transition-all",
                      isCorrect ? "bg-green-500/15" : isWrong ? "bg-red-500/15" : "bg-primary/10",
                    )}
                    style={{ width: `${pct}%` }}
                  />
                )}
                <div className="relative flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2 min-w-0">
                    {!voted && data.multiple && (
                      <div className={cn(
                        "w-4 h-4 rounded border-2 flex items-center justify-center shrink-0",
                        isSelected ? "bg-primary border-primary" : "border-muted-foreground/40",
                      )}>
                        {isSelected && <Check className="w-3 h-3 text-primary-foreground" />}
                      </div>
                    )}
                    <span className="truncate">{opt}</span>
                    {isCorrect && <Check className="w-4 h-4 text-green-500 shrink-0" />}
                  </div>
                  {voted && <span className="text-xs text-muted-foreground shrink-0">{pct}%</span>}
                </div>
              </button>
            )
          })}
        </div>

        {data.multiple && !voted && selected.length > 0 && (
          <button
            onClick={() => submitVote(selected)}
            className="w-full py-2 text-xs font-medium rounded-lg bg-primary text-primary-foreground hover:bg-primary/90 transition-colors"
          >
            {ru ? 'Проголосовать' : 'Vote'}
          </button>
        )}

        {voted && (
          <p className="text-xs text-muted-foreground text-center">
            {pluralVoters(total, ru)}
          </p>
        )}
      </div>
    </div>
  )
}
