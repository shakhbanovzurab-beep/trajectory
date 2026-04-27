import type { RichRunResult } from '@/src/lib/pyodide'
import { SafeHtml } from '@/src/components/ui/safe-html'

export default function PythonOutput({ result }: { result: RichRunResult }) {
  const hasAnything = result.stdout || result.error ||
    result.images.length > 0 || result.html || result.reprText
  if (!hasAnything) return null
  return (
    <div className="space-y-3 rounded-xl border border-border bg-muted/20 p-4">
      {result.stdout && (
        <pre className="text-xs font-mono whitespace-pre-wrap overflow-auto max-h-[320px]
          text-foreground leading-relaxed">
          {result.stdout}
        </pre>
      )}
      {result.html && (
        <SafeHtml
          html={result.html}
          className="text-sm overflow-x-auto [&_table]:min-w-full [&_table]:border-collapse
            [&_th]:text-left [&_th]:px-3 [&_th]:py-1.5 [&_th]:font-semibold
            [&_th]:border-b [&_th]:border-border
            [&_td]:px-3 [&_td]:py-1 [&_td]:border-b [&_td]:border-border/50
            [&_td]:font-mono [&_td]:text-xs"
        />
      )}
      {result.reprText && !result.html && (
        <pre className="text-xs font-mono whitespace-pre-wrap text-muted-foreground">
          {result.reprText}
        </pre>
      )}
      {result.images.map((img) => (
        <img
          key={img.slice(0, 48)}
          src={`data:image/png;base64,${img}`}
          alt="plot"
          className="max-w-full rounded border border-border bg-white"
        />
      ))}
      {result.error && (
        <pre className="text-xs font-mono whitespace-pre-wrap text-rose-600 dark:text-rose-400
          bg-rose-500/5 p-3 rounded">
          {result.error}
        </pre>
      )}
    </div>
  )
}
