import { useEffect } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import 'katex/dist/katex.min.css'
import type { LearnStep } from '@/src/lib/learnApi'
import { learnApi } from '@/src/lib/learnApi'

interface Props {
  step: LearnStep
  onComplete: () => void
}

export default function BlockStep({ step, onComplete }: Props) {
  const markdown = typeof step.content.markdown === 'string'
    ? step.content.markdown : ''
  const alreadyDone = step.progress?.state === 'completed'

  useEffect(() => {
    if (alreadyDone || step.id === 0) return
    learnApi.saveProgress(step.id, { state: 'completed' })
      .then((r) => { if (r.state === 'completed') onComplete() })
      .catch(() => { /* best-effort autosave */ })
  }, [step.id, alreadyDone, onComplete])

  return (
    <div className="prose dark:prose-invert prose-lg max-w-none
      prose-headings:font-bold prose-headings:tracking-tight
      prose-h1:text-3xl prose-h2:text-2xl prose-h3:text-xl
      prose-p:text-[17px] prose-p:leading-relaxed
      prose-li:text-[17px] prose-li:leading-relaxed
      prose-strong:text-foreground prose-strong:font-semibold
      prose-code:text-sky-600 dark:prose-code:text-sky-400
      prose-code:bg-muted prose-code:px-1.5 prose-code:py-0.5
      prose-code:rounded prose-code:before:content-[''] prose-code:after:content-['']
      prose-a:text-sky-500 dark:prose-a:text-sky-400
      prose-a:no-underline hover:prose-a:underline">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
      >
        {markdown}
      </ReactMarkdown>
    </div>
  )
}
