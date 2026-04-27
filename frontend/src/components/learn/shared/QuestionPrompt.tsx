import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import 'katex/dist/katex.min.css'

export default function QuestionPrompt({ markdown }: { markdown: string }) {
  return (
    <div className="prose dark:prose-invert max-w-none
      prose-p:text-[17px] prose-p:leading-relaxed
      prose-code:text-sky-600 dark:prose-code:text-sky-400
      prose-code:bg-muted prose-code:px-1.5 prose-code:py-0.5
      prose-code:rounded prose-code:before:content-[''] prose-code:after:content-['']">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
      >
        {markdown}
      </ReactMarkdown>
    </div>
  )
}
