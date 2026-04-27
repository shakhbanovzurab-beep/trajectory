import { HelpCircle } from 'lucide-react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Popover, PopoverContent, PopoverTrigger } from '@/src/components/ui/popover'

interface Props {
  hint: string | null | undefined
  /** Optional width (px) applied to popover content — lets the hint pop-up
   * stretch to the width of the surrounding code container. */
  width?: number
}

export default function HintButton({ hint, width }: Props) {
  if (!hint) return null
  // maxWidth, not width — the popover may be narrower than the container when
  // the hint is short; but it must never exceed the container width.
  const style = width && width > 0 ? { maxWidth: width, width } : undefined
  return (
    <Popover>
      <PopoverTrigger asChild>
        <button
          type="button"
          className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground"
        >
          <HelpCircle className="w-4 h-4" />
          Подсказка
        </button>
      </PopoverTrigger>
      <PopoverContent
        side="top"
        align="start"
        sideOffset={8}
        collisionPadding={0}
        avoidCollisions={false}
        style={style}
        className="max-w-none box-border"
      >
        <div className="prose prose-sm dark:prose-invert max-w-none
          prose-code:text-sky-600 dark:prose-code:text-sky-400
          prose-code:bg-muted prose-code:px-1 prose-code:rounded
          prose-code:before:content-[''] prose-code:after:content-['']">
          <ReactMarkdown remarkPlugins={[remarkGfm]}>{hint}</ReactMarkdown>
        </div>
      </PopoverContent>
    </Popover>
  )
}
