import React, { useState } from 'react'
import ReactMarkdown from 'react-markdown'
import remarkGfm from 'remark-gfm'
import { Copy, Check } from 'lucide-react'
import { cn } from '@/src/lib/utils'

interface MarkdownMessageProps {
  content: string
  isOwn?: boolean
}

/** Strip markdown syntax for plain-text previews */
const stripMarkdown = (text: string): string =>
  text
    .replace(/```[\s\S]*?```/g, '[код]')
    .replace(/`([^`]+)`/g, '$1')
    .replace(/\*\*([^*]+)\*\*/g, '$1')
    .replace(/__([^_]+)__/g, '$1')
    .replace(/\*([^*]+)\*/g, '$1')
    .replace(/_([^_]+)_/g, '$1')
    .replace(/~~([^~]+)~~/g, '$1')
    .replace(/^#{1,6}\s+/gm, '')
    .replace(/\[([^\]]+)\]\([^)]+\)/g, '$1')
    .replace(/^[>\-*+]\s+/gm, '')
    .replace(/\n+/g, ' ')
    .trim()

/** Check if text contains markdown syntax */
export const hasMarkdown = (text: string): boolean =>
  /```|`[^`]+`|\*\*|__|~~|^#{1,6}\s|^\s*[-*+]\s|^\s*\d+\.\s|\[.*\]\(.*\)|^>\s/m.test(text)

/** Extract text from React children recursively */
const extractText = (node: React.ReactNode): string => {
  if (typeof node === 'string') return node
  if (typeof node === 'number') return String(node)
  if (!node) return ''
  if (Array.isArray(node)) return node.map(extractText).join('')
  if (typeof node === 'object' && 'props' in node) {
    return extractText((node as React.ReactElement).props.children)
  }
  return ''
}

function CodeBlock({ className, children, isOwn }: { className?: string; children?: React.ReactNode; isOwn?: boolean }) {
  const [copied, setCopied] = useState(false)
  const language = className?.replace('language-', '') || ''
  const code = extractText(children).replace(/\n$/, '')

  const handleCopy = () => {
    navigator.clipboard.writeText(code).catch(() => {})
    setCopied(true)
    setTimeout(() => setCopied(false), 2000)
  }

  return (
    <div className={cn("relative group rounded-lg overflow-hidden my-2", isOwn ? "bg-primary-foreground/10 border border-primary-foreground/10" : "bg-muted border border-border")}>
      <div className={cn("flex items-center justify-between px-3 py-1 text-[10px] uppercase tracking-wider font-bold", isOwn ? "bg-primary-foreground/5 text-primary-foreground/40" : "bg-muted text-muted-foreground")}>
        <span>{language || 'code'}</span>
        <button onClick={handleCopy} className={cn("flex items-center gap-1 px-2 py-0.5 rounded transition-all", isOwn ? "hover:bg-primary-foreground/10 text-primary-foreground/50" : "hover:bg-accent text-muted-foreground")}>
          {copied ? <Check className="w-3 h-3" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="overflow-x-auto p-3 text-[13px] leading-relaxed !bg-transparent !m-0">
        <code className={className}>{children}</code>
      </pre>
    </div>
  )
}

export function MarkdownMessage({ content, isOwn }: MarkdownMessageProps) {
  return (
    <div className="markdown-msg text-sm">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          code({ className, children, ...props }) {
            const isInline = !className
            if (isInline) {
              return (
                <code
                  className={cn("px-1 py-0.5 rounded text-[13px]", isOwn ? "bg-primary-foreground/10" : "bg-muted")}
                  {...props}
                >
                  {children}
                </code>
              )
            }
            return <CodeBlock className={className} isOwn={isOwn}>{children}</CodeBlock>
          },
          pre({ children }) {
            return <>{children}</>
          },
          a({ href, children }) {
            const isSafe = href && /^(https?:|mailto:|tel:)/i.test(href)
            if (!isSafe) return <span>{children}</span>
            return (
              <a href={href} target="_blank" rel="noopener noreferrer" className="text-blue-400 underline underline-offset-2 hover:opacity-80">
                {children}
              </a>
            )
          },
          table({ children }) {
            return (
              <div className="overflow-x-auto my-2">
                <table className="w-full text-[13px] border-collapse border-border">{children}</table>
              </div>
            )
          },
          th({ children }) {
            return <th className="px-2 py-1 text-left font-semibold border border-border bg-muted">{children}</th>
          },
          td({ children }) {
            return <td className="px-2 py-1 border border-border">{children}</td>
          },
          blockquote({ children }) {
            return (
              <blockquote className={cn("border-l-2 pl-3 my-2 italic", isOwn ? "border-primary-foreground/30 text-primary-foreground/70" : "border-primary text-muted-foreground")}>
                {children}
              </blockquote>
            )
          },
          ul({ children }) {
            return <ul className="list-disc pl-5 my-1 space-y-0.5">{children}</ul>
          },
          ol({ children }) {
            return <ol className="list-decimal pl-5 my-1 space-y-0.5">{children}</ol>
          },
          h1({ children }) {
            return <h1 className="text-base font-bold mt-2 mb-1">{children}</h1>
          },
          h2({ children }) {
            return <h2 className="text-sm font-bold mt-2 mb-0.5">{children}</h2>
          },
          h3({ children }) {
            return <h3 className="text-sm font-semibold mt-1.5 mb-0.5">{children}</h3>
          },
          hr() {
            return <hr className="my-2 border-border" />
          },
          p({ children }) {
            return <p className="my-0.5 leading-relaxed">{children}</p>
          },
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  )
}
