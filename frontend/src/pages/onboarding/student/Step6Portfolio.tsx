import { Input } from '@/src/components/ui/input'
import { Button } from '@/src/components/ui/button'
import { Plus, Trash2 } from 'lucide-react'

export interface PortfolioRef {
  title: string
  url: string
  description: string
}

export interface Language {
  language: string
  level: string
}

export interface PortfolioRefWithKey extends PortfolioRef {
  _key: string
}

export interface Step6State {
  portfolio_refs: PortfolioRefWithKey[]
  languages: Language[]
}

export const STEP6_INITIAL: Step6State = {
  portfolio_refs: [],
  languages: [],
}

export function step6IsValid(_s: Step6State): boolean {
  return true
}

interface Props {
  value: Step6State
  onChange: (next: Step6State) => void
}

export default function Step6Portfolio({ value, onChange }: Props) {
  const addPortfolio = () =>
    onChange({
      ...value,
      portfolio_refs: [
        ...value.portfolio_refs,
        { _key: `p-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, title: '', url: '', description: '' },
      ],
    })

  const removePortfolio = (key: string) =>
    onChange({
      ...value,
      portfolio_refs: value.portfolio_refs.filter(p => p._key !== key),
    })

  const updatePortfolio = (key: string, field: keyof PortfolioRef, v: string) =>
    onChange({
      ...value,
      portfolio_refs: value.portfolio_refs.map(p =>
        p._key === key ? { ...p, [field]: v } : p,
      ),
    })

  return (
    <div className="space-y-6">
      <Block label="Учебные / личные / коммерческие проекты">
        <div className="space-y-3">
          {value.portfolio_refs.map(p => (
            <div key={p._key} className="space-y-2 p-3 rounded-lg bg-muted/40">
              <div className="flex gap-2">
                <Input
                  placeholder="Название проекта"
                  value={p.title}
                  onChange={e => updatePortfolio(p._key, 'title', e.target.value)}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  onClick={() => removePortfolio(p._key)}
                  aria-label="Удалить"
                >
                  <Trash2 className="w-4 h-4" />
                </Button>
              </div>
              <Input
                placeholder="Ссылка (Я.Диск, Behance, GitHub, ArchDaily…)"
                value={p.url}
                onChange={e => updatePortfolio(p._key, 'url', e.target.value)}
              />
              <textarea
                placeholder="Краткое описание: ваша роль, объект, разделы"
                value={p.description}
                onChange={e => updatePortfolio(p._key, 'description', e.target.value)}
                rows={2}
                className="w-full p-2 rounded-md border border-input bg-background text-sm"
              />
            </div>
          ))}
          <Button variant="outline" onClick={addPortfolio} className="w-full">
            <Plus className="w-4 h-4 mr-2" /> Добавить проект
          </Button>
        </div>
      </Block>
    </div>
  )
}

function Block({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2">
      <span className="text-sm font-medium block">{label}</span>
      {children}
    </div>
  )
}
