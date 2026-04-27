import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { CheckCircle2, XCircle, Info } from 'lucide-react'
import { cn } from '@/src/lib/utils'

type Tone = 'correct' | 'wrong' | 'neutral'

const _PALETTE: Record<Tone, string> = {
  correct: 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/30',
  wrong: 'bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/30',
  neutral: 'bg-muted text-foreground border-border',
}

const _ICON: Record<Tone, typeof CheckCircle2> = {
  correct: CheckCircle2,
  wrong: XCircle,
  neutral: Info,
}

interface Props {
  tone: Tone
  title?: string
  body: string
  className?: string
}

export default function AnswerBanner({ tone, title, body, className }: Props) {
  const Icon = _ICON[tone]
  return (
    <div
      className={cn(
        'rounded-lg border px-4 py-3 flex items-start gap-3',
        _PALETTE[tone],
        className,
      )}
    >
      <Icon className="w-5 h-5 shrink-0 mt-0.5" />
      <div className="flex-1 space-y-1 min-w-0">
        {title && <p className="font-semibold leading-snug">{title}</p>}
        <div className="prose prose-sm dark:prose-invert max-w-none
          prose-p:my-1 prose-p:leading-snug
          prose-code:text-inherit prose-code:bg-black/10 dark:prose-code:bg-white/10
          prose-code:px-1 prose-code:rounded prose-code:before:content-['']
          prose-code:after:content-['']">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{body}</ReactMarkdown>
        </div>
      </div>
    </div>
  )
}
