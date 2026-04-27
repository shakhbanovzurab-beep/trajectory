import { useState } from 'react'
import { Copy, Check } from 'lucide-react'
import InlineCodeEditor from '@/src/components/learn/InlineCodeEditor'
import type { LearnStep } from '@/src/lib/learnApi'
import { toast } from 'sonner'

interface Props {
  step: LearnStep
}

function _language(content: Record<string, unknown>): string {
  const raw = content.language
  return typeof raw === 'string' && raw.length > 0 ? raw : 'python'
}

function _code(content: Record<string, unknown>): string {
  const raw = content.code
  return typeof raw === 'string' ? raw : ''
}

function _filename(content: Record<string, unknown>): string | null {
  const raw = content.filename
  return typeof raw === 'string' && raw.length > 0 ? raw : null
}

export default function CodeSnippetStep({ step }: Props) {
  const code = _code(step.content)
  const language = _language(step.content)
  const filename = _filename(step.content)
  const [copied, setCopied] = useState(false)

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(code)
      setCopied(true)
      toast.success('Скопировано')
      setTimeout(() => setCopied(false), 1600)
    } catch {
      toast.error('Не удалось скопировать — разрешите доступ к буферу обмена')
    }
  }

  return (
    <div className="rounded-xl border border-border overflow-hidden">
      <div className="flex items-center justify-between px-4 py-2 text-xs
        uppercase tracking-wider text-muted-foreground bg-muted/40
        border-b border-border">
        <span className="font-semibold truncate">
          {filename ?? 'Код'}
        </span>
        <div className="flex items-center gap-3">
          <span className="font-mono">{language.toUpperCase()}</span>
          <button
            type="button"
            onClick={copy}
            className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded
              border border-border bg-background hover:bg-accent
              text-[11px] text-muted-foreground hover:text-foreground
              transition-colors"
            title="Скопировать код"
          >
            {copied
              ? <><Check className="w-3 h-3 text-emerald-500" /> Скопировано</>
              : <><Copy className="w-3 h-3" /> Копировать</>}
          </button>
        </div>
      </div>
      <InlineCodeEditor
        value={code}
        language={language}
        height="auto"
        readOnly
        minimal
        showLineNumbers
      />
    </div>
  )
}
