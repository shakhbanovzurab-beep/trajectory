import { useState, useEffect } from 'react'
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query'
import { adminApi, type GrowthHypothesis, type HypothesisCreate } from '@/src/lib/adminApi'
import { Zap, Plus, ChevronDown, ChevronUp, Trash2, Loader2 } from 'lucide-react'
import { Button } from '@/src/components/ui/button'

// ── Constants ────────────────────────────────────────────────────────────────

const CATEGORIES = ['Привлечение', 'Активация', 'Удержание', 'Монетизация', 'Реферальная программа']
const STATUSES = ['Новая', 'В работе', 'Проверена', 'Отклонена']

const CATEGORY_COLORS: Record<string, string> = {
  'Привлечение': 'bg-blue-100 text-blue-700 dark:bg-blue-900/40 dark:text-blue-300',
  'Активация': 'bg-purple-100 text-purple-700 dark:bg-purple-900/40 dark:text-purple-300',
  'Удержание': 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  'Монетизация': 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
  'Реферальная программа': 'bg-orange-100 text-orange-700 dark:bg-orange-900/40 dark:text-orange-300',
}

const STATUS_COLORS: Record<string, string> = {
  'Новая': 'bg-muted text-muted-foreground',
  'В работе': 'bg-yellow-100 text-yellow-700 dark:bg-yellow-900/40 dark:text-yellow-300',
  'Проверена': 'bg-green-100 text-green-700 dark:bg-green-900/40 dark:text-green-300',
  'Отклонена': 'bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300',
}

const STATUS_ICONS: Record<string, string> = {
  'Новая': '↑', 'В работе': '⏳', 'Проверена': '✓', 'Отклонена': '✗',
}

function iceColor(score: number): string {
  if (score >= 8) return 'text-green-600 dark:text-green-400'
  if (score >= 6) return 'text-yellow-600 dark:text-yellow-400'
  return 'text-red-500 dark:text-red-400'
}

// ── ICE Bar ──────────────────────────────────────────────────────────────────

function ICEBar({ label, value, color }: { label: string; value: number; color: string }) {
  return (
    <div className="flex items-center gap-2">
      <span className="text-xs font-bold w-3">{label}</span>
      <div className={`h-2.5 rounded-full ${color}`} style={{ width: `${value * 10}%`, minWidth: 8 }} />
      <span className="text-xs text-muted-foreground">{value}</span>
    </div>
  )
}

// ── Hypothesis Card ──────────────────────────────────────────────────────────

function HypothesisCard({
  hyp, index, onDelete, onStatusChange,
}: {
  hyp: GrowthHypothesis
  index: number
  onDelete: (id: number) => void
  onStatusChange: (id: number, status: string) => void
}) {
  const [expanded, setExpanded] = useState(false)

  return (
    <div className="rounded-xl border bg-card p-5 space-y-3">
      <div className="flex items-start justify-between gap-4">
        <div className="flex items-start gap-3 flex-1 min-w-0">
          <span className="text-xs font-bold text-muted-foreground mt-0.5 shrink-0">#{index + 1}</span>
          <div className="flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 mb-1">
              <h3 className="font-semibold text-sm">{hyp.title}</h3>
              <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium shrink-0 ${CATEGORY_COLORS[hyp.category] ?? 'bg-muted text-muted-foreground'}`}>
                {hyp.category}
              </span>
              <span className={`text-[11px] px-2 py-0.5 rounded-full font-medium shrink-0 ${STATUS_COLORS[hyp.status] ?? 'bg-muted text-muted-foreground'}`}>
                {STATUS_ICONS[hyp.status]} {hyp.status}
              </span>
            </div>
            {hyp.description && (
              <p className="text-xs text-muted-foreground leading-relaxed">{hyp.description}</p>
            )}
            {hyp.expected_result && (
              <p className="text-xs text-primary mt-1 font-medium">→ {hyp.expected_result}</p>
            )}
          </div>
        </div>

        {/* ICE Score */}
        <div className="text-right shrink-0">
          <div className="text-[10px] text-muted-foreground mb-0.5">ICE Score</div>
          <div className={`text-2xl font-bold ${iceColor(hyp.ice_score)}`}>{hyp.ice_score.toFixed(1)}</div>
          <div className="mt-2 space-y-1">
            <ICEBar label="I" value={hyp.impact} color="bg-orange-400" />
            <ICEBar label="C" value={hyp.confidence} color="bg-blue-400" />
            <ICEBar label="E" value={hyp.ease} color="bg-purple-400" />
          </div>
        </div>
      </div>

      {/* Footer actions */}
      <div className="flex items-center justify-between pt-1 border-t border-border/40">
        <div className="flex items-center gap-2">
          <select
            value={hyp.status}
            onChange={e => onStatusChange(hyp.id, e.target.value)}
            className="text-xs bg-transparent border border-border rounded px-2 py-1 cursor-pointer"
          >
            {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
          </select>
          {hyp.ai_comment && (
            <button type="button"
              onClick={() => setExpanded(!expanded)}
              className="flex items-center gap-1 text-xs text-muted-foreground hover:text-foreground transition-colors"
            >
              Комментарий AI {expanded ? <ChevronUp className="size-3" /> : <ChevronDown className="size-3" />}
            </button>
          )}
        </div>
        <button type="button"
          onClick={() => onDelete(hyp.id)}
          className="text-muted-foreground hover:text-destructive transition-colors"
        >
          <Trash2 className="size-3.5" />
        </button>
      </div>

      {/* AI Comment */}
      {expanded && hyp.ai_comment && (
        <div className="text-xs text-muted-foreground bg-muted/40 rounded-lg p-3 leading-relaxed">
          <span className="font-semibold text-foreground">AI-аналитик: </span>
          {hyp.ai_comment}
        </div>
      )}
    </div>
  )
}

// ── Add Hypothesis Form ──────────────────────────────────────────────────────

const EMPTY_FORM: HypothesisCreate = {
  title: '', description: '', category: 'Привлечение',
  impact: 5, confidence: 5, ease: 5, expected_result: '', status: 'Новая',
}

function AddHypothesisModal({ onClose, onSave }: { onClose: () => void; onSave: (d: HypothesisCreate) => void }) {
  const [form, setForm] = useState<HypothesisCreate>(EMPTY_FORM)

  const set = (k: keyof HypothesisCreate, v: string | number) =>
    setForm(prev => ({ ...prev, [k]: v }))

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    if (!form.title.trim()) return
    onSave(form)
  }

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className="bg-card rounded-2xl shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
        <div className="p-6 space-y-4">
          <h2 className="font-bold text-lg">Новая гипотеза</h2>
          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="hyp-title" className="text-xs font-medium text-muted-foreground">Название *</label>
              <input id="hyp-title" value={form.title} onChange={e => set('title', e.target.value)} required className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm" placeholder="Короткое описание гипотезы" />
            </div>
            <div>
              <label htmlFor="hyp-description" className="text-xs font-medium text-muted-foreground">Описание</label>
              <textarea id="hyp-description" value={form.description ?? ''} onChange={e => set('description', e.target.value)} rows={3} className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm resize-none" placeholder="Что именно нужно сделать..." />
            </div>
            <div>
              <label htmlFor="hyp-expected" className="text-xs font-medium text-muted-foreground">Ожидаемый результат</label>
              <input id="hyp-expected" value={form.expected_result ?? ''} onChange={e => set('expected_result', e.target.value)} className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm" placeholder="+20% конверсии за 30 дней" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <label htmlFor="hyp-category" className="text-xs font-medium text-muted-foreground">Категория</label>
                <select id="hyp-category" value={form.category} onChange={e => set('category', e.target.value)} className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm">
                  {CATEGORIES.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label htmlFor="hyp-status" className="text-xs font-medium text-muted-foreground">Статус</label>
                <select id="hyp-status" value={form.status} onChange={e => set('status', e.target.value)} className="mt-1 w-full rounded-lg border bg-background px-3 py-2 text-sm">
                  {STATUSES.map(s => <option key={s} value={s}>{s}</option>)}
                </select>
              </div>
            </div>
            <div className="space-y-3">
              {(['impact', 'confidence', 'ease'] as const).map(k => (
                <div key={k}>
                  <div className="flex justify-between text-xs font-medium text-muted-foreground mb-1">
                    <span>{{ impact: 'Impact (Влияние)', confidence: 'Confidence (Уверенность)', ease: 'Ease (Лёгкость)' }[k]}</span>
                    <span className="font-bold text-foreground">{form[k]}</span>
                  </div>
                  <input aria-label="Поле ввода" type="range" min={1} max={10} value={form[k]} onChange={e => set(k, Number(e.target.value))} className="w-full accent-primary" />
                </div>
              ))}
            </div>
            <div className="flex gap-2 pt-2">
              <Button type="submit" className="flex-1">Добавить</Button>
              <Button type="button" variant="outline" onClick={onClose}>Отмена</Button>
            </div>
          </form>
        </div>
      </div>
    </div>
  )
}

// ── Main Page ────────────────────────────────────────────────────────────────

export default function AdminHypotheses() {
  const qc = useQueryClient()
  const [category, setCategory] = useState('')
  const [showForm, setShowForm] = useState(false)
  const [generating, setGenerating] = useState(false)

  const { data: hypotheses = [], isLoading } = useQuery({
    // react-doctor-disable-next-line react-doctor/no-event-handler -- intentional effect (data load / livekit / auth / media / mount-only)
    queryKey: ['admin-hypotheses', category],
    queryFn: () => adminApi.getHypotheses(category || undefined),
  })

  // Auto-generate when the page first loads with no hypotheses
  useEffect(() => {
    // react-doctor-disable-next-line react-doctor/no-event-handler -- intentional effect (data load / livekit / auth / media / mount-only)
    if (!isLoading && hypotheses.length === 0 && !generating && !category) {
      // react-doctor-disable-next-line react-doctor/no-chain-state-updates -- intentional effect (data load / livekit / auth / media / mount-only)
      setGenerating(true)
      adminApi.generateHypotheses(30)
        .then(() => qc.invalidateQueries({ queryKey: ['admin-hypotheses'] }))
        .catch(() => {})
        .finally(() => setGenerating(false))
    }
  // eslint_disable-next-line react-hooks/exhaustive-deps
  // react-doctor-disable-next-line react-doctor/exhaustive-deps -- intentional effect (data load / livekit / auth / media / mount-only)
  }, [isLoading])

  const createMut = useMutation({
    mutationFn: (d: HypothesisCreate) => adminApi.createHypothesis(d),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ['admin-hypotheses'] }); setShowForm(false) },
  })

  const deleteMut = useMutation({
    mutationFn: (id: number) => adminApi.deleteHypothesis(id),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-hypotheses'] }),
  })

  const updateMut = useMutation({
    mutationFn: ({ id, status }: { id: number; status: string }) =>
      adminApi.updateHypothesis(id, { status }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin-hypotheses'] }),
  })

  async function handleGenerate() {
    setGenerating(true)
    try {
      await adminApi.generateHypotheses(30)
      qc.invalidateQueries({ queryKey: ['admin-hypotheses'] })
    } finally {
      setGenerating(false)
    }
  }

  return (
    <div className="space-y-6 p-6">
      {/* Header */}
      <div className="flex items-start justify-between flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-bold">Гипотезы роста</h1>
          <p className="text-sm text-muted-foreground">Бэклог гипотез роста по пиратским метрикам</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" onClick={handleGenerate} disabled={generating} className="gap-2">
            {generating ? <Loader2 className="size-4 animate-spin" /> : <Zap className="size-4" />}
            {generating ? 'Генерирую...' : 'Сгенерировать'}
          </Button>
          <Button onClick={() => setShowForm(true)} className="gap-2">
            <Plus className="size-4" />
            Добавить гипотезу
          </Button>
        </div>
      </div>

      {/* Filter bar */}
      <div className="flex items-center gap-3 flex-wrap">
        <div className="flex items-center gap-2 font-semibold text-sm">
          <Zap className="size-4 text-primary" />
          Гипотезы роста
          <span className="bg-muted text-muted-foreground text-xs px-2 py-0.5 rounded-full">{hypotheses.length} гипотез</span>
        </div>
        <div className="ml-auto">
          <select
            value={category}
            onChange={e => setCategory(e.target.value)}
            className="rounded-lg border bg-card px-3 py-1.5 text-sm"
          >
            <option value="">Все категории</option>
            {Array.from(new Set(hypotheses.map(h => h.category))).toSorted().map(c => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
      </div>

      {/* List */}
      {isLoading && (
        <div className="flex justify-center py-12">
          <Loader2 className="size-6 animate-spin text-muted-foreground" />
        </div>
      )}

      {!isLoading && hypotheses.length === 0 && (
        <div className="text-center py-16 text-muted-foreground">
          <Zap className="size-10 mx-auto mb-3 opacity-30" />
          <p className="font-medium">Нет гипотез</p>
          <p className="text-sm mt-1">Нажмите «Сгенерировать»: AI проанализирует метрики и предложит идеи</p>
        </div>
      )}

      <div className="space-y-4">
        {hypotheses.map((h, i) => (
          <HypothesisCard
            key={h.id}
            hyp={h}
            index={i}
            onDelete={id => deleteMut.mutate(id)}
            onStatusChange={(id, status) => updateMut.mutate({ id, status })}
          />
        ))}
      </div>

      {showForm && (
        <AddHypothesisModal
          onClose={() => setShowForm(false)}
          onSave={d => createMut.mutate(d)}
        />
      )}
    </div>
  )
}
