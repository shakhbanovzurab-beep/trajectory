import { useEffect, useReducer } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/src/components/ui/dialog'
import { Button } from '@/src/components/ui/button'
import { Textarea } from '@/src/components/ui/textarea'
import { Skeleton } from '@/src/components/ui/skeleton'
import { learnApi } from '@/src/lib/learnApi'
import { Sparkles } from 'lucide-react'
import { toast } from 'sonner'

interface ExplainState {
  open: boolean
  stepId: number | null
  fragment: string
  context: string | null
  question: string
  loading: boolean
  answer: string | null
}

type Action =
  | { type: 'open'; stepId: number; fragment: string; context: string | null }
  | { type: 'close' }
  | { type: 'question'; value: string }
  | { type: 'loading'; value: boolean }
  | { type: 'answer'; value: string }

const _initial: ExplainState = {
  open: false, stepId: null, fragment: '', context: null,
  question: '', loading: false, answer: null,
}

function _reduce(state: ExplainState, action: Action): ExplainState {
  switch (action.type) {
    case 'open':
      return {
        ...state, open: true,
        stepId: action.stepId, fragment: action.fragment, context: action.context,
        question: '', answer: null, loading: false,
      }
    case 'close': return { ..._initial }
    case 'question': return { ...state, question: action.value }
    case 'loading': return { ...state, loading: action.value }
    case 'answer': return { ...state, answer: action.value, loading: false }
  }
}

interface ExplainController {
  open: (stepId: number, fragment: string, context: string | null) => void
}

export function useExplainDialog(): {
  controller: ExplainController
  element: React.ReactElement
} {
  const [state, dispatch] = useReducer(_reduce, _initial)

  const ask = async () => {
    if (!state.stepId) return
    dispatch({ type: 'loading', value: true })
    try {
      const res = await learnApi.aiExplain(
        state.stepId, state.fragment, state.context, state.question || null,
      )
      dispatch({ type: 'answer', value: res.answer })
    } catch (e) {
      toast.error(e instanceof Error ? e.message : 'AI недоступен')
      dispatch({ type: 'loading', value: false })
    }
  }

  useEffect(() => {
    if (state.open && state.stepId && state.fragment && !state.answer && !state.loading) {
      // Auto-ask without follow-up question on open.
      ask()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.open, state.stepId, state.fragment])

  const element = (
    <Dialog
      open={state.open}
      onOpenChange={(v) => { if (!v) dispatch({ type: 'close' }) }}
    >
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-sky-400" />
            Объяснение от нейросети
          </DialogTitle>
        </DialogHeader>
        <div className="space-y-4 max-h-[60vh] overflow-y-auto">
          <blockquote className="rounded bg-sky-500/5 px-3 py-2 text-sm text-muted-foreground italic">
            {state.fragment}
          </blockquote>
          {state.loading && !state.answer && (
            <div className="space-y-2">
              <Skeleton className="h-4 w-full" />
              <Skeleton className="h-4 w-3/4" />
              <Skeleton className="h-4 w-5/6" />
            </div>
          )}
          {state.answer && (
            <div className="prose dark:prose-invert prose-sm max-w-none">
              <ReactMarkdown remarkPlugins={[remarkGfm]}>{state.answer}</ReactMarkdown>
            </div>
          )}
        </div>
        <div className="space-y-2 border-t border-white/10 pt-3">
          <label htmlFor="ai-followup" className="text-xs text-muted-foreground">
            Уточните вопрос (опционально)
          </label>
          <Textarea
            id="ai-followup"
            rows={2}
            value={state.question}
            onChange={(e) => dispatch({ type: 'question', value: e.target.value })}
            placeholder="Например: приведи пример на pandas"
          />
          <div className="flex justify-end">
            <Button onClick={ask} disabled={state.loading}>
              {state.loading ? 'Думаю…' : 'Спросить ещё'}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )

  return {
    controller: {
      open: (stepId, fragment, context) =>
        dispatch({ type: 'open', stepId, fragment, context }),
    },
    element,
  }
}
