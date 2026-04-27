import { Plus, Trash2 } from 'lucide-react'
import { Button } from '@/src/components/ui/button'
import { Input } from '@/src/components/ui/input'
import { Textarea } from '@/src/components/ui/textarea'
import type { GitTaskContent } from '../stepRegistry'

type GitCheck = Record<string, unknown> & { type: string }

interface Props {
  value: GitTaskContent
  onChange: (value: GitTaskContent) => void
}

export default function GitTaskContentEditor({ value, onChange }: Props) {
  const starterList = Object.entries(value.starter_files ?? {})

  const setStarterPath = (oldPath: string, newPath: string) => {
    if (newPath === oldPath || !newPath.trim()) return
    const next = { ...value.starter_files }
    next[newPath] = next[oldPath] ?? ''
    delete next[oldPath]
    onChange({ ...value, starter_files: next })
  }

  const setStarterBody = (path: string, body: string) => {
    onChange({
      ...value,
      starter_files: { ...value.starter_files, [path]: body },
    })
  }

  const addStarter = () => {
    const base = 'README.md'
    const path = value.starter_files?.[base] != null ? `file${starterList.length + 1}.txt` : base
    onChange({
      ...value,
      starter_files: { ...value.starter_files, [path]: '' },
    })
  }

  const removeStarter = (path: string) => {
    const next = { ...value.starter_files }
    delete next[path]
    onChange({ ...value, starter_files: next })
  }

  const setCheck = (idx: number, patch: Record<string, unknown>) => {
    onChange({
      ...value,
      checks: value.checks.map((c, i) => (i === idx ? { ...c, ...patch } : c)),
    })
  }

  const addCheck = () => {
    onChange({
      ...value,
      checks: [...value.checks, { type: 'file_exists', path: 'README.md' }],
    })
  }

  const removeCheck = (idx: number) => {
    onChange({ ...value, checks: value.checks.filter((_, i) => i !== idx) })
  }

  const checkWithKey = value.checks.map((c, idx) => ({
    _key: `${idx}-${String(c.type)}`, c, idx,
  }))

  return (
    <div className="space-y-6">
      <label className="block space-y-1">
        <span className="text-xs font-medium text-muted-foreground">Инструкция</span>
        <Textarea
          rows={4} value={value.instructions}
          onChange={(e) => onChange({ ...value, instructions: e.target.value })}
          placeholder="Склонируйте репозиторий, создайте ветку feat/intro и сделайте коммит…"
        />
      </label>

      <label className="block space-y-1">
        <span className="text-xs font-medium text-muted-foreground">Ветка по умолчанию</span>
        <Input
          value={value.default_branch}
          onChange={(e) => onChange({ ...value, default_branch: e.target.value })}
          placeholder="main"
        />
      </label>

      <div className="space-y-2">
        <p className="text-xs font-medium text-muted-foreground">Файлы-стартер</p>
        {starterList.map(([path, body]) => (
          <div key={path} className="space-y-1 rounded border border-border p-2">
            <div className="flex items-center gap-2">
              <Input
                value={path}
                onChange={(e) => setStarterPath(path, e.target.value)}
                placeholder="path/to/file.md"
                className="font-mono text-xs"
              />
              <Button size="sm" variant="ghost" className="text-rose-500"
                onClick={() => removeStarter(path)}>
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            </div>
            <Textarea
              rows={4}
              value={body}
              onChange={(e) => setStarterBody(path, e.target.value)}
              className="font-mono text-xs"
            />
          </div>
        ))}
        <Button variant="outline" size="sm" onClick={addStarter}>
          <Plus className="w-3.5 h-3.5 mr-1" /> Файл-стартер
        </Button>
      </div>

      <div className="space-y-2">
        <p className="text-xs font-medium text-muted-foreground">Автопроверки</p>
        {checkWithKey.map(({ _key, c, idx }) => {
          const kind = String(c.type)
          const path = String((c as GitCheck).path ?? '')
          const needle = String((c as GitCheck).needle ?? '')
          const branch = String((c as GitCheck).branch ?? '')
          const n = Number((c as GitCheck).n ?? 1)
          return (
            <div key={_key} className="flex items-center gap-2">
              <select
                value={kind}
                onChange={(e) => setCheck(idx, { type: e.target.value })}
                className="h-9 rounded-md border border-border bg-background px-2 text-xs"
              >
                <option value="file_exists">Файл существует</option>
                <option value="file_contains">Файл содержит</option>
                <option value="branch_exists">Ветка существует</option>
                <option value="commit_count_min">Минимум коммитов</option>
              </select>
              {kind === 'file_exists' && (
                <Input
                  value={path}
                  onChange={(e) => setCheck(idx, { path: e.target.value })}
                  placeholder="README.md" className="font-mono text-xs"
                />
              )}
              {kind === 'file_contains' && (
                <>
                  <Input
                    value={path}
                    onChange={(e) => setCheck(idx, { path: e.target.value })}
                    placeholder="README.md" className="font-mono text-xs"
                  />
                  <Input
                    value={needle}
                    onChange={(e) => setCheck(idx, { needle: e.target.value })}
                    placeholder="подстрока" className="text-xs"
                  />
                </>
              )}
              {kind === 'branch_exists' && (
                <Input
                  value={branch}
                  onChange={(e) => setCheck(idx, { branch: e.target.value })}
                  placeholder="feat/intro" className="font-mono text-xs"
                />
              )}
              {kind === 'commit_count_min' && (
                <Input
                  type="number" value={n}
                  onChange={(e) => setCheck(idx, { n: Number(e.target.value) })}
                  className="w-24"
                />
              )}
              <Button size="sm" variant="ghost" className="text-rose-500"
                onClick={() => removeCheck(idx)}>
                <Trash2 className="w-3.5 h-3.5" />
              </Button>
            </div>
          )
        })}
        <Button variant="outline" size="sm" onClick={addCheck}>
          <Plus className="w-3.5 h-3.5 mr-1" /> Автопроверка
        </Button>
      </div>
    </div>
  )
}
