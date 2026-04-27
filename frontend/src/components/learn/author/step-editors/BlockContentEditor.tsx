import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import remarkMath from 'remark-math'
import rehypeKatex from 'rehype-katex'
import { Textarea } from '@/src/components/ui/textarea'
import type { BlockContent } from '@/src/components/learn/author/stepRegistry'

interface Props {
  value: BlockContent
  onChange: (value: BlockContent) => void
}

export default function BlockContentEditor({ value, onChange }: Props) {
  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
      <div className="space-y-1">
        <p className="text-xs font-medium text-muted-foreground">Markdown</p>
        <Textarea
          rows={14}
          value={value.markdown}
          onChange={(e) => onChange({ markdown: e.target.value })}
          placeholder="# Заголовок…"
          className="font-mono text-sm"
        />
      </div>
      <div className="space-y-1">
        <p className="text-xs font-medium text-muted-foreground">Предпросмотр</p>
        <div className="rounded-md border border-border bg-muted/20 p-4 min-h-[320px]
          prose prose-sm dark:prose-invert max-w-none
          prose-code:text-sky-600 dark:prose-code:text-sky-400
          prose-code:bg-muted prose-code:px-1.5 prose-code:rounded
          prose-code:before:content-[''] prose-code:after:content-['']">
          <ReactMarkdown
            remarkPlugins={[remarkGfm, remarkMath]}
            rehypePlugins={[rehypeKatex]}
          >
            {value.markdown || '*Ничего не написано*'}
          </ReactMarkdown>
        </div>
      </div>
    </div>
  )
}
