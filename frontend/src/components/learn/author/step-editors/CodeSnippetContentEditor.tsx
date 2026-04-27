import { Input } from '@/src/components/ui/input'
import InlineCodeEditor from '@/src/components/learn/InlineCodeEditor'
import type { CodeSnippetContent } from '@/src/components/learn/author/stepRegistry'

const _LANGUAGES: Array<{ value: string; label: string }> = [
  { value: 'python', label: 'Python' },
  { value: 'sql', label: 'SQL' },
  { value: 'typescript', label: 'TypeScript' },
  { value: 'javascript', label: 'JavaScript' },
  { value: 'bash', label: 'Bash' },
  { value: 'yaml', label: 'YAML' },
  { value: 'json', label: 'JSON' },
  { value: 'markdown', label: 'Markdown' },
]

interface Props {
  value: CodeSnippetContent
  onChange: (value: CodeSnippetContent) => void
}

export default function CodeSnippetContentEditor({ value, onChange }: Props) {
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-[1fr_180px] gap-3">
        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted-foreground">
            Имя файла (отображается в шапке)
          </span>
          <Input
            value={value.filename}
            onChange={(e) => onChange({ ...value, filename: e.target.value })}
            placeholder="preprocess.py"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-xs font-medium text-muted-foreground">Язык</span>
          <select
            value={value.language}
            onChange={(e) => onChange({ ...value, language: e.target.value })}
            className="h-9 w-full rounded-md border border-border bg-background px-2 text-sm"
          >
            {_LANGUAGES.map((l) => (
              <option key={l.value} value={l.value}>{l.label}</option>
            ))}
          </select>
        </label>
      </div>
      <div className="space-y-1">
        <p className="text-xs font-medium text-muted-foreground">Код</p>
        <div className="rounded-md border border-border overflow-hidden">
          <InlineCodeEditor
            value={value.code}
            onChange={(v) => onChange({ ...value, code: v })}
            language={value.language}
            height="auto"
            showLineNumbers
          />
        </div>
      </div>
    </div>
  )
}
